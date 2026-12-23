require('dotenv').config();

const http = require('http');

const fs = require('fs/promises'); // still needed: serveStatic() reads html/css/images from disk
const path = require('path');
const { URL } = require('url');
const crypto = require('crypto');
const pool = require('./db');
const razorpay = require("./razorpay");
const { handleWhatsAppWebhook } = require('./whatsapp-bot');
const { ensureAdminSchema } = require('./admin-schema');
const { handleAdminApi, normalizeStatus, canTransition, recordStatusChange, adjustStock } = require('./admin-api');

// Customer authentication utilities
const { hashPassword, verifyPassword, createCustomerToken, verifyCustomerToken, getGoogleTokens, getGoogleUser } = require('./auth');

const rootDir = __dirname;
// Static asset roots. server.js lives in backend/, so frontend/ and admin/ are
// its siblings and the project root is one level up.
const projectDir = path.normalize(path.join(rootDir, '..'));
const frontendDir = path.normalize(path.join(rootDir, '..', 'frontend'));
const adminDir = path.normalize(path.join(rootDir, '..', 'admin'));
const port = Number(process.env.PORT || 3000);
const adminUsername = process.env.ADMIN_USERNAME || 'admin';
const adminPassword = process.env.ADMIN_PASSWORD || 'Swadeshi@2026';
const sessions = new Map();

// ---------------------------------------------------------------------------
// Host & Portal Security Configuration
//
// Architecture:
//   One EC2 backend serves TWO portals based on explicit Host allowlists:
//     Customer Portal : yourdomain.com, www.yourdomain.com
//     Owner Portal    : owner.yourdomain.com
//
// Unrecognized hosts are rejected with HTTP 421 Misdirected Request.
// ---------------------------------------------------------------------------
const _ownerHostsRaw = (process.env.OWNER_HOST || 'owner.yourdomain.com,localhost,127.0.0.1').trim();
const OWNER_HOSTS = new Set(
  _ownerHostsRaw.split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
);

const _customerHostsRaw = (process.env.CUSTOMER_HOST || 'yourdomain.com,www.yourdomain.com').trim();
const CUSTOMER_HOSTS = new Set(
  _customerHostsRaw.split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
);

const _apiHostsRaw = (process.env.API_HOST || 'api.yourdomain.com,api.swadeshinatural.com').trim();
const API_HOSTS = new Set(
  _apiHostsRaw.split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
);

console.log(`[Portal Security] Owner hosts allowlist: ${[...OWNER_HOSTS].join(', ')}`);
console.log(`[Portal Security] Customer hosts allowlist: ${[...CUSTOMER_HOSTS].join(', ')}`);
console.log(`[Portal Security] API hosts allowlist: ${[...API_HOSTS].join(', ')}`);

/**
 * Extract, trim, lowercase, and remove port numbers from the Host header.
 * e.g. "owner.yourdomain.com:443" → "owner.yourdomain.com"
 */
function getRequestHost(req) {
  // Prefer X-Forwarded-Host (set by proxies like AWS ALB or Nginx) when present.
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || '';
  return hostHeader.split(':')[0].trim().toLowerCase();
}

/**
 * Returns true ONLY if the request Host matches an explicit Owner host.
 */
function isOwnerPortal(req) {
  return OWNER_HOSTS.has(getRequestHost(req));
}

/**
 * Returns true ONLY if the request Host matches an explicit Customer host.
 */
function isCustomerPortal(req) {
  return CUSTOMER_HOSTS.has(getRequestHost(req));
}

/**
 * Returns true if the request Host exists in either the Owner, Customer, or API allowlist.
 */
function isKnownHost(req) {
  const host = getRequestHost(req);
  return OWNER_HOSTS.has(host) || CUSTOMER_HOSTS.has(host) || API_HOSTS.has(host);
}

/**
 * Build explicit CORS allowed origins list.
 */
function buildAllowedOrigins() {
  const origins = new Set();
  origins.add('https://yourdomain.com');
  origins.add('https://www.yourdomain.com');
  origins.add('https://owner.yourdomain.com');

  if (process.env.ALLOWED_ORIGINS) {
    process.env.ALLOWED_ORIGINS.split(',').forEach(o => {
      if (o.trim()) origins.add(o.trim().toLowerCase());
    });
  }

  [...OWNER_HOSTS, ...CUSTOMER_HOSTS].forEach(h => {
    origins.add(`http://${h}`);
    origins.add(`https://${h}`);
    if (h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost')) {
      origins.add(`http://${h}:${port}`);
    }
  });

  return origins;
}
const ALLOWED_ORIGINS = buildAllowedOrigins();

// Vercel gives every preview deployment a unique hostname. Allow previews for
// this project so registration/login can be tested before the custom domain is
// promoted, without opening the API to arbitrary Vercel applications.
function isAllowedCorsOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin) ||
    /^https:\/\/swadesi-products-[a-z0-9-]+\.vercel\.app$/i.test(origin);
}

// Rate Limiting globals
const rateLimits = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_REQS = 5;
const MAX_ORDER_REQS = 10;
// /api/auth/google just redirects to Google — it's not a credential-guessing
// target like /api/login, so it gets its own, more generous bucket.
const MAX_GOOGLE_AUTH_REQS = 30;
// Event signups are public and lightweight, so they get their own bucket.
const MAX_EVENT_REQS = 20;

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // Use a safer CSP that works with Razorpay, Google Auth, YouTube images, and Supabase
  res.setHeader('Content-Security-Policy', "default-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://accounts.google.com; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://fonts.googleapis.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https://via.placeholder.com https://*.googleusercontent.com https://*.youtube.com https://*.ytimg.com; font-src 'self' https://fonts.gstatic.com; frame-src 'self' https://api.razorpay.com; connect-src 'self' https://api.razorpay.com https://oauth2.googleapis.com");
}

function checkRateLimit(req, type, limit, windowMs) {
  const ip = req.socket.remoteAddress || 'unknown';
  const key = `${type}:${ip}`;
  const now = Date.now();
  let record = rateLimits.get(key);
  if (!record || now > record.resetTime) {
    record = { count: 0, resetTime: now + windowMs };
  }
  record.count++;
  rateLimits.set(key, record);
  return record.count <= limit;
}
// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    // API data is always live (products, orders, categories). Never let a
    // browser or proxy serve a stale copy — that hid newly added categories.
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0'
  });
  res.end(JSON.stringify(payload));
  // Return true so callers (notably the admin-api dispatcher) can detect that a
  // response was sent and stop further fall-through processing.
  return true;
}

function sendText(res, statusCode, text, contentType) {
  res.writeHead(statusCode, { 'Content-Type': contentType || 'text/plain; charset=utf-8' });
  res.end(text);
}

// ---------------------------------------------------------------------------
// Google reviews (Places API "New")
//
// Powers the storefront "Customer Reviews" section with genuine, auto-updating
// reviews from the Google Business Profile. Configure with:
//   GOOGLE_PLACES_API_KEY  — a Google Maps Platform key with Places API (New)
//                            enabled (server-side, so no HTTP-referrer limit)
//   GOOGLE_PLACE_ID        — the "ChIJ…" place id of the store
// If either is missing we reply { configured:false } and the storefront keeps
// showing its built-in reviews, so the section never breaks.
// ---------------------------------------------------------------------------
const GOOGLE_MAPS_SEARCH_URL = 'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent('Swadeshi Natural Products Kukatpally Hyderabad');
const REVIEWS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // cache for 6 hours
let _reviewsCache = { at: 0, payload: null };

async function fetchGoogleReviews() {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;
  if (!apiKey || !placeId) {
    return { configured: false, reviews: [], rating: null, total: null, mapsUrl: GOOGLE_MAPS_SEARCH_URL };
  }
  if (_reviewsCache.payload && Date.now() - _reviewsCache.at < REVIEWS_CACHE_TTL_MS) {
    return _reviewsCache.payload;
  }
  const response = await fetch(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
    {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'displayName,rating,userRatingCount,googleMapsUri,reviews'
      }
    }
  );
  if (!response.ok) throw new Error(`Places API responded ${response.status}`);
  const data = await response.json();

  const reviews = (data.reviews || [])
    .map((r) => {
      const attribution = r.authorAttribution || {};
      return {
        author: attribution.displayName || 'Google user',
        photo: attribution.photoUri || '',
        rating: Number(r.rating) || 5,
        text: (r.text && r.text.text) || '',
        relativeTime: r.relativePublishTimeDescription || '',
        time: r.publishTime || '',
        url: r.googleMapsUri || ''
      };
    })
    .filter((r) => r.text)
    // Best first: highest rating, then most recent.
    .sort((a, b) => (b.rating - a.rating) || (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0))
    .slice(0, 4);

  const payload = {
    configured: true,
    rating: data.rating || null,
    total: data.userRatingCount || null,
    placeName: (data.displayName && data.displayName.text) || '',
    mapsUrl: data.googleMapsUri || GOOGLE_MAPS_SEARCH_URL,
    reviews
  };
  _reviewsCache = { at: Date.now(), payload };
  return payload;
}

function parseCookies(header) {
  const cookies = {};
  String(header || '').split(';').forEach((pair) => {
    const index = pair.indexOf('=');
    if (index === -1) return;
    const key = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    cookies[key] = decodeURIComponent(value);
  });
  return cookies;
}

function createSession(username) {
  const token = crypto.randomUUID();
  sessions.set(token, { username, createdAt: Date.now() });
  return token;
}

function getSession(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.swadeshi_admin_session;
  if (!token) return null;
  return sessions.get(token) || null;
}

// Identity of the signed-in admin, used for audit trails (stock movements,
// order status history, internal notes). Falls back to a generic label.
function getAdminName(req) {
  const session = getSession(req);
  return (session && session.username) || 'admin';
}

function requireAdmin(req, res) {
  // If request originates from customer portal, return 404 (for APIs) or redirect to home (for pages)
  if (!isOwnerPortal(req)) {
    if (req.url.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Not found' });
    } else {
      res.writeHead(302, { Location: '/' });
      res.end();
    }
    return false;
  }
  // Independent session authentication check
  if (getSession(req)) return true;

  if (req.url.startsWith('/api/')) {
    sendJson(res, 401, { error: 'Unauthorized' });
    return false;
  }
  res.writeHead(302, { Location: '/login.html' });
  res.end();
  return false;
}

function setSessionCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `swadeshi_admin_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict`
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'swadeshi_admin_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
}

// Customer cookie helpers
function setCustomerCookie(res, token) {
  const payload = verifyCustomerToken(token) || {};
  const customerId = String(payload.customerId || payload.userId || payload.id || '');
  res.setHeader(
    'Set-Cookie',
    [
      `customer_jwt=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
      `customer_uid=${encodeURIComponent(customerId)}; Path=/; SameSite=Lax; Max-Age=604800`
    ]
  );
}

function clearCustomerCookie(res) {
  res.setHeader('Set-Cookie', [
    'customer_jwt=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'customer_uid=; Path=/; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
  ]);
}

// Middleware: verify customer JWT on each request
function requireCustomer(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let token = cookies.customer_jwt;
  if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
  }
  if (!token) {
    if (req.url.startsWith('/api/')) {
      sendJson(res, 401, { error: 'Unauthorized' });
      return false;
    }
    res.writeHead(302, { Location: '/login.html' });
    res.end();
    return false;
  }
  try {
    const payload = verifyCustomerToken(token);
    if (!payload) {
      if (req.url.startsWith('/api/')) {
        sendJson(res, 401, { error: 'Unauthorized' });
        return false;
      }
      res.writeHead(302, { Location: '/login.html' });
      res.end();
      return false;
    }
    const customerId = String(payload.customerId || payload.userId || payload.id || '');
    if (!customerId) {
      if (req.url.startsWith('/api/')) {
        sendJson(res, 401, { error: 'Unauthorized' });
        return false;
      }
      res.writeHead(302, { Location: '/login.html' });
      res.end();
      return false;
    }
    req.customerId = customerId;
    req.user = { id: customerId, customerId: customerId, email: payload.email, name: payload.name };
    return true;
  } catch (e) {
    if (req.url.startsWith('/api/')) {
      sendJson(res, 401, { error: 'Unauthorized' });
      return false;
    }
    res.writeHead(302, { Location: '/login.html' });
    res.end();
    return false;
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) { // 1MB limit
      const err = new Error('Payload Too Large');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (e) {
    const err = new Error('Invalid JSON');
    err.status = 400;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// normalization (unchanged in shape from the JSON version, still the single
// source of truth for what a "clean" product/order/customer object looks like)
// ---------------------------------------------------------------------------

function normalizeImages(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }
  return String(value || '')
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function numericOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function slugifyProduct(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeProduct(input) {
  const images = normalizeImages(input.images || input.image || input.image_url || '');
  const name = String(input.name || input.title || 'Product').trim();
  const category = String(input.cat || input.category || input.catLabel || 'cosmetic').trim();
  const id = String(input.id || input.sku || `SWD-${Date.now()}`);
  return {
    id,
    name,
    title: String(input.title || name),
    cat: category,
    catLabel: String(input.catLabel || input.category || category),
    telugu: String(input.telugu || input.subtitle || input.pack || 'Standard pack'),
    price: Number(input.price || 0),
    oldPrice: Number(input.oldPrice || input.old_price || 0),
    discount: Number(input.discount || 0),
    stock: Number(input.stock || 0),
    rating: Number(input.rating || 4.5),
    seller: String(input.seller || 'Swadeshi Natural Products'),
    delivery: String(input.delivery || 'Delivery in 2-4 days'),
    description: String(input.description || ''),
    image: String(input.image || input.image_url || images[0] || ''),
    images,
    color: String(input.color || '#8a9a52'),
    initials: String(input.initials || ''),
    featured: input.featured !== false,
    active: input.active !== false,
    // ---- Phase 1 admin fields (all optional, additive) ----
    sku: String(input.sku || id),
    barcode: String(input.barcode || ''),
    subcategory: String(input.subcategory || ''),
    slug: String(input.slug || slugifyProduct(name)),
    shortDescription: String(input.shortDescription || input.short_description || ''),
    cost: Number(input.cost || 0),
    minStock: Number(input.minStock != null ? input.minStock : (input.min_stock != null ? input.min_stock : 5)),
    weight: numericOrNull(input.weight),
    packSize: String(input.packSize || input.pack_size || input.telugu || ''),
    videoUrl: String(input.videoUrl || input.video_url || ''),
    seoTitle: String(input.seoTitle || input.seo_title || ''),
    seoDescription: String(input.seoDescription || input.seo_description || ''),
    purchaseDisabled: input.purchaseDisabled === true || input.purchase_disabled === true,
    bestseller: input.bestseller === true,
    newArrival: input.newArrival === false || input.new_arrival === false ? false : true,
    availableFrom: input.availableFrom || input.available_from || null
  };
}

function normalizeOrder(input) {
  const itemDetails = Array.isArray(input.itemDetails) ? input.itemDetails : [];
  const address = String(input.address || input.locality || '');
  return {
    id: String(input.id || `SWD-${Date.now().toString().slice(-6)}`),
    customer: String(input.customer || input.customer_name || input.name || 'Customer'),
    customerPhone: String(input.customerPhone || input.customer_phone || input.phone || ''),
    customerEmail: String(input.customerEmail || input.customer_email || input.email || ''),
    locality: String(input.locality || address.split(',')[0] || ''),
    address,
    notes: String(input.notes || ''),
    items: Number(input.items || itemDetails.reduce((sum, item) => sum + Number(item.quantity || 0), 0) || 0),
    itemDetails,
    amount: Number(input.amount || input.total_price || input.total || 0),
    paymentStatus: String(input.paymentStatus || 'Completed'),
    status: String(input.status || 'Paid'),
    createdAt: String(input.createdAt || new Date().toISOString())
  };
}

function publicOrder(order) {
  return {
    id: order.id,
    customer: order.customer,
    customerPhone: order.customerPhone,
    locality: order.locality,
    address: order.address,
    items: order.items,
    itemDetails: order.itemDetails || [],
    amount: order.amount,
    paymentStatus: order.paymentStatus || 'Completed',
    status: order.status || 'Paid',
    createdAt: order.createdAt || ''
  };
}

function normalizeCustomer(input) {
  return {
    name: String(input.name || 'Customer'),
    loc: String(input.loc || ''),
    orders: Number(input.orders || 0),
    spend: Number(input.spend || 0),
    since: String(input.since || '')
  };
}

// ---------------------------------------------------------------------------
// row <-> API-shape mappers (Postgres uses snake_case columns; the frontend
// contract uses camelCase — these are the only new pieces vs. the JSON version)
// ---------------------------------------------------------------------------

function rowToProduct(row) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    cat: row.cat,
    catLabel: row.cat_label,
    telugu: row.telugu,
    price: Number(row.price),
    oldPrice: Number(row.old_price),
    discount: Number(row.discount),
    stock: row.stock,
    rating: Number(row.rating),
    seller: row.seller,
    delivery: row.delivery,
    description: row.description,
    image: row.image,
    images: row.images || [],
    color: row.color,
    initials: row.initials,
    featured: row.featured,
    active: row.active,
    // ---- Phase 1 admin fields ----
    sku: row.sku || row.id,
    barcode: row.barcode || '',
    subcategory: row.subcategory || '',
    slug: row.slug || '',
    shortDescription: row.short_description || '',
    cost: Number(row.cost || 0),
    minStock: row.min_stock == null ? 5 : Number(row.min_stock),
    weight: row.weight == null ? null : Number(row.weight),
    packSize: row.pack_size || '',
    videoUrl: row.video_url || '',
    seoTitle: row.seo_title || '',
    seoDescription: row.seo_description || '',
    purchaseDisabled: row.purchase_disabled === true,
    bestseller: row.bestseller === true,
    newArrival: row.new_arrival !== false,
    availableFrom: row.available_from || null
  };
}

function rowToOrder(row) {
  return {
    id: row.id,
    customer: row.customer,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    locality: row.locality,
    address: row.address,
    notes: row.notes,
    items: row.items,
    itemDetails: row.item_details || [],
    amount: Number(row.amount),
    paymentStatus: row.payment_status,
    status: row.status,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at
  };
}

function rowToCustomer(row) {
  return {
    name: row.name,
    loc: row.loc,
    orders: row.orders,
    spend: Number(row.spend),
    since: row.since
  };
}

// ---------------------------------------------------------------------------
// data-access functions — every JSON readDb()/writeDb() call site becomes one
// of these
// ---------------------------------------------------------------------------

async function fetchAllProducts() {
  const { rows } = await pool.query('SELECT * FROM products ORDER BY created_at DESC');
  return rows.map(rowToProduct);
}

async function fetchProductById(id) {
  const { rows } = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
  return rows[0] ? rowToProduct(rows[0]) : null;
}

/**
 * Attach each product's active pack-size variants to the product objects.
 * Display-only for the storefront: checkout still prices from products.price/stock,
 * so this only surfaces the available pack sizes (and their prices) to customers.
 * The per-pack purchase cost is admin-only, so it is only attached when the
 * caller explicitly asks for it (`opts.includeCost`).
 */
async function attachActiveVariants(products, opts = {}) {
  if (!products.length) return products;
  const ids = products.map(p => String(p.id));
  const { rows } = await pool.query(
    `SELECT id, product_id, sku, pack_size, price, mrp, stock, weight, cost, is_default
       FROM product_variants
      WHERE active = TRUE AND product_id = ANY($1::text[])
      ORDER BY product_id, price ASC`,
    [ids]
  );
  const byProduct = new Map();
  for (const r of rows) {
    const pid = String(r.product_id);
    const list = byProduct.get(pid) || [];
    const variant = {
      id: r.id,
      sku: r.sku,
      packSize: r.pack_size || '',
      price: Number(r.price),
      mrp: r.mrp == null ? null : Number(r.mrp),
      stock: Number(r.stock || 0),
      weight: r.weight == null ? null : Number(r.weight),
      isDefault: r.is_default === true
    };
    if (opts.includeCost) variant.cost = r.cost == null ? 0 : Number(r.cost);
    list.push(variant);
    byProduct.set(pid, list);
  }
  for (const p of products) {
    p.variants = byProduct.get(String(p.id)) || [];
  }
  return products;
}

async function fetchAllOrders() {
  const { rows } = await pool.query('SELECT * FROM orders ORDER BY created_at DESC');
  return rows.map(rowToOrder);
}

// Every order that belongs to one customer. Newer orders carry user_id; orders
// placed before that link existed are matched by the customer's own email or
// phone (only when they still have no user_id) so the full order history shows.
async function fetchOrdersForCustomer(customerId) {
  const { rows: customerRows } = await pool.query(
    'SELECT email, phone FROM customers WHERE id = $1',
    [customerId]
  );
  const email = String((customerRows[0] && customerRows[0].email) || '').trim().toLowerCase();
  const phone = String((customerRows[0] && customerRows[0].phone) || '').replace(/\D/g, '');
  const { rows } = await pool.query(
    `SELECT * FROM orders
      WHERE user_id = $1
         OR (
              user_id IS NULL
              AND (
                ($2 <> '' AND lower(customer_email) = $2)
                OR ($3 <> '' AND regexp_replace(coalesce(customer_phone, ''), '\\D', '', 'g') = $3)
              )
            )
      ORDER BY created_at DESC`,
    [customerId, email, phone]
  );
  return rows.map(rowToOrder);
}

async function fetchAllCustomers() {
  const { rows } = await pool.query('SELECT * FROM customers ORDER BY name ASC');
  return rows.map(rowToCustomer);
}

function rowToCategory(row) {
  return {
    id: row.id,
    label: row.label,
    sortOrder: Number(row.sort_order || 0),
    active: row.active !== false
  };
}

async function fetchAllCategories() {
  const { rows } = await pool.query(
    'SELECT * FROM categories ORDER BY sort_order ASC, label ASC'
  );
  return rows.map(rowToCategory);
}

function slugifyCategory(label) {
  const slug = String(label || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `category-${Date.now()}`;
}

async function upsertCategory(input) {
  const label = String(input.label || '').trim();
  const id = String(input.id || slugifyCategory(label)).trim();
  const { rows } = await pool.query(
    `INSERT INTO categories (id, label, sort_order, active, updated_at)
     VALUES ($1,$2,$3,$4, now())
     ON CONFLICT (id) DO UPDATE SET
       label = EXCLUDED.label, sort_order = EXCLUDED.sort_order,
       active = EXCLUDED.active, updated_at = now()
     RETURNING *`,
    [id, label, Number(input.sortOrder || 0), input.active !== false]
  );
  return rowToCategory(rows[0]);
}

async function deleteCategory(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Removing a catalogue also removes the products that belonged to it so the
    // storefront never shows an empty category the admin already deleted.
    await client.query('DELETE FROM products WHERE cat = $1', [id]);
    await client.query('DELETE FROM categories WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

let categoriesTableReady = false;
async function ensureCategoriesTable() {
  if (categoriesTableReady) return;
  // The table may already exist (created by an earlier migration) without the
  // columns this feature needs, so create it if missing and then add any
  // missing columns before seeding.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS categories (
      id          TEXT PRIMARY KEY,
      label       TEXT NOT NULL,
      telugu_label TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE categories ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE categories ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE categories ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
  `);
  // Seed the table from categories already present on existing products so no
  // legacy catalogue disappears when this table is created for the first time.
  await pool.query(`
    INSERT INTO categories (id, label)
    SELECT cat, COALESCE(MAX(NULLIF(cat_label, '')), cat)
    FROM products
    WHERE cat IS NOT NULL AND cat <> ''
    GROUP BY cat
    ON CONFLICT (id) DO NOTHING;
  `);
  // Real catalogue categories the laptop nav pins. Created once so the storefront
  // can rely on them; they stay fully manageable from the admin panel afterwards.
  await pool.query(`
    INSERT INTO categories (id, label) VALUES
      ('desi-rice', 'Desi rice'),
      ('cereal-pulses', 'Cereal Pulses'),
      ('dryfruits', 'Dryfruits'),
      ('hair-care', 'Hair care')
    ON CONFLICT (id) DO NOTHING;
  `);
  categoriesTableReady = true;
}

async function upsertProduct(product) {
  const { rows } = await pool.query(
    `INSERT INTO products
       (id, name, title, cat, cat_label, telugu, price, old_price, discount,
        stock, rating, seller, delivery, description, image, images, color,
        initials, featured, active, sku, barcode, subcategory, slug,
        short_description, cost, min_stock, weight, pack_size, video_url,
        seo_title, seo_description, purchase_disabled, bestseller, new_arrival,
        available_from, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
             $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36, now())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name, title = EXCLUDED.title, cat = EXCLUDED.cat,
       cat_label = EXCLUDED.cat_label, telugu = EXCLUDED.telugu, price = EXCLUDED.price,
       old_price = EXCLUDED.old_price, discount = EXCLUDED.discount, stock = EXCLUDED.stock,
       rating = EXCLUDED.rating, seller = EXCLUDED.seller, delivery = EXCLUDED.delivery,
       description = EXCLUDED.description, image = EXCLUDED.image, images = EXCLUDED.images,
       color = EXCLUDED.color, initials = EXCLUDED.initials, featured = EXCLUDED.featured,
       active = EXCLUDED.active, sku = EXCLUDED.sku, barcode = EXCLUDED.barcode,
       subcategory = EXCLUDED.subcategory, slug = EXCLUDED.slug,
       short_description = EXCLUDED.short_description, cost = EXCLUDED.cost,
       min_stock = EXCLUDED.min_stock, weight = EXCLUDED.weight,
       pack_size = EXCLUDED.pack_size, video_url = EXCLUDED.video_url,
       seo_title = EXCLUDED.seo_title, seo_description = EXCLUDED.seo_description,
       purchase_disabled = EXCLUDED.purchase_disabled, bestseller = EXCLUDED.bestseller,
       new_arrival = EXCLUDED.new_arrival, available_from = EXCLUDED.available_from,
       updated_at = now()
     RETURNING *`,
    [
      product.id, product.name, product.title, product.cat, product.catLabel,
      product.telugu, product.price, product.oldPrice, product.discount,
      product.stock, product.rating, product.seller, product.delivery,
      product.description, product.image, JSON.stringify(product.images),
      product.color, product.initials, product.featured, product.active,
      product.sku, product.barcode, product.subcategory, product.slug,
      product.shortDescription, product.cost, product.minStock, product.weight,
      product.packSize, product.videoUrl, product.seoTitle, product.seoDescription,
      product.purchaseDisabled, product.bestseller, product.newArrival,
      product.availableFrom
    ]
  );
  return rowToProduct(rows[0]);
}

async function replaceAllProducts(productList) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM products');
    for (const product of productList) {
      await client.query(
        `INSERT INTO products
           (id, name, title, cat, cat_label, telugu, price, old_price, discount,
            stock, rating, seller, delivery, description, image, images, color,
            initials, featured, active, sku, barcode, subcategory, slug,
            short_description, cost, min_stock, weight, pack_size, video_url,
            seo_title, seo_description, purchase_disabled, bestseller, new_arrival,
            available_from)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
                 $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36)`,
        [
          product.id, product.name, product.title, product.cat, product.catLabel,
          product.telugu, product.price, product.oldPrice, product.discount,
          product.stock, product.rating, product.seller, product.delivery,
          product.description, product.image, JSON.stringify(product.images),
          product.color, product.initials, product.featured, product.active,
          product.sku, product.barcode, product.subcategory, product.slug,
          product.shortDescription, product.cost, product.minStock, product.weight,
          product.packSize, product.videoUrl, product.seoTitle, product.seoDescription,
          product.purchaseDisabled, product.bestseller, product.newArrival,
          product.availableFrom
        ]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function deleteProduct(id) {
  await pool.query('DELETE FROM products WHERE id = $1', [id]);
}

/**
 * Replace a product's pack-size variants with the rows the admin submitted and
 * keep the product aggregate in sync (stock = sum of active variants, and the
 * first row drives the listing price / MRP / pack label). Runs in one
 * transaction so a failure never leaves a half-written variant set.
 */
async function syncProductVariants(productId, variants) {
  const rowsIn = Array.isArray(variants) ? variants : [];
  const clean = rowsIn
    .map((v) => {
      const src = v || {};
      return {
        packSize: String(src.packSize || src.pack_size || '').trim(),
        price: Number(src.price || 0) || 0,
        mrp: src.mrp == null || src.mrp === '' ? 0 : Number(src.mrp) || 0,
        cost: src.cost == null || src.cost === '' ? 0 : Number(src.cost) || 0,
        stock: Math.max(0, Math.floor(Number(src.stock || 0) || 0)),
        active: src.active !== false
      };
    })
    .filter((v) => v.packSize);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM product_variants WHERE product_id = $1', [productId]);
    let totalStock = 0;
    let defaultPrice = 0;
    let defaultMrp = 0;
    let defaultPack = '';
    let defaultCost = 0;
    for (let i = 0; i < clean.length; i++) {
      const v = clean[i];
      const isDefault = i === 0;
      await client.query(
        `INSERT INTO product_variants
           (product_id, sku, pack_size, price, mrp, stock, cost, weight, active, is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,$8,$9)`,
        [productId, `${productId}-${i + 1}`, v.packSize, v.price, v.mrp, v.stock, v.cost, v.active, isDefault]
      );
      if (v.active) totalStock += v.stock;
      if (isDefault) { defaultPrice = v.price; defaultMrp = v.mrp; defaultPack = v.packSize; defaultCost = v.cost; }
    }
    if (clean.length) {
      await client.query(
        `UPDATE products
            SET stock = $2, price = $3, old_price = $4, pack_size = $5, cost = $6, updated_at = now()
          WHERE id = $1`,
        [productId, totalStock, defaultPrice, defaultMrp, defaultPack, defaultCost]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function insertOrder(order) {
  const { rows } = await pool.query(
    `INSERT INTO orders
       (id, customer, customer_phone, customer_email, locality, address, notes,
        items, item_details, amount, payment_status, status, created_at, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING *`,
    [
      order.id, order.customer, order.customerPhone, order.customerEmail,
      order.locality, order.address, order.notes, order.items,
      JSON.stringify(order.itemDetails), order.amount, order.paymentStatus,
      order.status, order.createdAt, order.userId || null
    ]
  );
  return rowToOrder(rows[0]);
}

function normalizeRequestedItems(itemDetails) {
  if (!Array.isArray(itemDetails)) return [];
  const quantityByKey = new Map();
  const metaByKey = new Map();
  for (const item of itemDetails) {
    const id = String(item && item.id ? item.id : '').trim();
    if (!id) continue;
    const rawQuantity = Number(item.quantity || 0);
    const quantity = Number.isFinite(rawQuantity) && rawQuantity > 0 ? Math.floor(rawQuantity) : 0;
    if (!quantity) continue;
    const variantSku = String((item && (item.variantSku || item.variant_sku)) || '').trim();
    // A product can be bought in several pack sizes; each pack is its own line.
    const key = variantSku ? `${id}::${variantSku}` : id;
    quantityByKey.set(key, (quantityByKey.get(key) || 0) + quantity);
    if (!metaByKey.has(key)) metaByKey.set(key, { id, variantSku });
  }
  return Array.from(quantityByKey.entries()).map(([key, quantity]) => {
    const meta = metaByKey.get(key) || { id: key, variantSku: '' };
    return { id: meta.id, variantSku: meta.variantSku, quantity };
  });
}

async function validateOrderItemsAvailability(itemDetails) {
  const requestedItems = normalizeRequestedItems(itemDetails);
  if (!requestedItems.length) {
    return { ok: false, error: 'Order must include at least one valid item.' };
  }

  const ids = Array.from(new Set(requestedItems.map((item) => item.id)));
  const { rows } = await pool.query(
    'SELECT id, name, title, price, stock, active FROM products WHERE id = ANY($1::text[])',
    [ids]
  );
  const byId = new Map(rows.map((row) => [String(row.id), row]));

  // Pack-size variants carry their own price/stock, so resolve them by SKU.
  const variantSkus = Array.from(new Set(requestedItems.map((i) => i.variantSku).filter(Boolean)));
  const variantBySku = new Map();
  if (variantSkus.length) {
    const vres = await pool.query(
      'SELECT product_id, sku, price, stock, pack_size, active FROM product_variants WHERE sku = ANY($1::text[])',
      [variantSkus]
    );
    for (const v of vres.rows) variantBySku.set(String(v.sku), v);
  }

  const unavailableItems = [];
  let serverAmount = 0;
  const pricedItems = [];

  for (const item of requestedItems) {
    const product = byId.get(item.id);
    if (!product) {
      unavailableItems.push({ id: item.id, reason: 'not_found', requestedQty: item.quantity, availableStock: 0 });
      continue;
    }

    const variant = item.variantSku ? variantBySku.get(item.variantSku) : null;
    // A requested pack size must exist, belong to this product and be active.
    if (item.variantSku && (!variant || String(variant.product_id) !== item.id || variant.active === false)) {
      unavailableItems.push({
        id: item.id,
        name: product.title || product.name || item.id,
        reason: 'not_found',
        requestedQty: item.quantity,
        availableStock: 0
      });
      continue;
    }

    const stock = Number((variant ? variant.stock : product.stock) || 0);
    const active = product.active !== false;
    const label = variant && variant.pack_size ? `${product.title || product.name || item.id} (${variant.pack_size})` : (product.title || product.name || item.id);

    if (!active || stock <= 0) {
      unavailableItems.push({
        id: item.id,
        name: label,
        reason: 'out_of_stock',
        requestedQty: item.quantity,
        availableStock: Math.max(0, stock)
      });
      continue;
    }

    if (item.quantity > stock) {
      unavailableItems.push({
        id: item.id,
        name: label,
        reason: 'insufficient_stock',
        requestedQty: item.quantity,
        availableStock: stock
      });
      continue;
    }

    // Price always comes from the database — never trust a client-supplied price.
    const price = Number((variant ? variant.price : product.price) || 0);
    serverAmount += price * item.quantity;
    pricedItems.push({
      id: item.id,
      name: label,
      quantity: item.quantity,
      price,
      variantSku: item.variantSku || '',
      packSize: variant && variant.pack_size ? variant.pack_size : ''
    });
  }

  return {
    ok: unavailableItems.length === 0,
    unavailableItems,
    requestedItems,
    pricedItems,
    serverAmount: Math.round(serverAmount * 100) / 100
  };
}

let paymentIntentsTableReady = false;
async function ensurePaymentIntentsTable() {
  if (paymentIntentsTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_intents (
      razorpay_order_id TEXT PRIMARY KEY,
      amount_paise INTEGER NOT NULL,
      item_details JSONB NOT NULL,
      customer_id TEXT,
      used BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS google_id TEXT;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS picture TEXT;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS password_hash TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id INTEGER;
  `);
  paymentIntentsTableReady = true;
}

async function updateOrder(id, mergedOrder) {
  const { rows } = await pool.query(
    `UPDATE orders SET
       customer = $2, customer_phone = $3, customer_email = $4, locality = $5,
       address = $6, notes = $7, items = $8, item_details = $9, amount = $10,
       payment_status = $11, status = $12
     WHERE id = $1
     RETURNING *`,
    [
      id, mergedOrder.customer, mergedOrder.customerPhone, mergedOrder.customerEmail,
      mergedOrder.locality, mergedOrder.address, mergedOrder.notes, mergedOrder.items,
      JSON.stringify(mergedOrder.itemDetails), mergedOrder.amount,
      mergedOrder.paymentStatus, mergedOrder.status
    ]
  );
  return rows[0] ? rowToOrder(rows[0]) : null;
}

// ---------------------------------------------------------------------------
// static file serving (unchanged — nothing to do with the database)
// ---------------------------------------------------------------------------

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8'
};

async function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;

  // Never serve sensitive files, regardless of which root they resolve from.
  const blockList = ['.env', 'package.json', 'package-lock.json', 'server.js', 'auth.js', 'db.js', 'razorpay.js', 'migrate-schema.js', '.git'];
  if (blockList.some(block => safePath.includes(block))) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  try {
    // Admin URLs come from admin/ (the '/admin' prefix maps onto that folder);
    // every other path resolves from frontend/ first, then the project root
    // (shared assets such as design-system.css).
    const candidates = [];
    if (safePath === '/admin' || safePath === '/admin.html') {
      candidates.push({ base: adminDir, rel: 'admin.html' });
    } else if (safePath.startsWith('/admin/')) {
      candidates.push({ base: adminDir, rel: safePath.slice(7) });
    }

    // If it's an owner portal request, prioritize the admin directory for any file.
    if (isOwnerPortal(req)) {
      candidates.push({ base: adminDir, rel: safePath });
    }

    candidates.push({ base: frontendDir, rel: safePath });
    candidates.push({ base: projectDir, rel: safePath });

    let targetPath = null;
    for (const { base, rel } of candidates) {
      const candidate = path.normalize(path.join(base, rel));
      if (!candidate.startsWith(projectDir)) continue;
      try {
        const stat = await fs.stat(candidate);
        targetPath = stat.isDirectory() ? path.join(candidate, 'index.html') : candidate;
        if (stat.isDirectory()) await fs.stat(targetPath);
        break;
      } catch {
        // Not here; try the next location.
      }
    }

    if (!targetPath) {
      sendText(res, 404, 'Not found');
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const data = await fs.readFile(targetPath);
    const headers = { 'Content-Type': contentTypes[ext] || 'application/octet-stream' };
    // HTML pages embed the app logic, so never cache them — a stale page is
    // exactly what keeps a freshly added category from showing up.
    if (ext === '.html') {
      headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    }
    res.writeHead(200, headers);
    res.end(data);
  } catch {
    sendText(res, 404, 'Not found');
  }
}

// ---------------------------------------------------------------------------
// HTTP server / routes
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const requestHost = getRequestHost(req);

  // TASK 2: Reject Unknown / Unrecognized Hosts
  if (!isKnownHost(req)) {
    console.warn(`[Security Alert] Rejected request from unknown host "${requestHost}" | Method: ${req.method} | URL: ${req.url} | IP: ${req.socket.remoteAddress}`);
    return sendJson(res, 421, { error: 'Misdirected Request: Unrecognized Host header' });
  }

  const host = req.headers.host || 'localhost:3000';
  const requestUrl = new URL(req.url, `http://${host}`);
  const pathname = requestUrl.pathname;

  // TASK 3: Tighten CORS — validate origin strictly against allowlist
  const origin = req.headers.origin ? req.headers.origin.trim().toLowerCase() : null;
  const isOriginAllowed = origin && isAllowedCorsOrigin(origin);

  if (isOriginAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  applySecurityHeaders(res);

  if (req.method === 'OPTIONS') {
    if (origin && !isOriginAllowed) {
      return sendJson(res, 403, { error: 'Forbidden cross-origin request' });
    }
    res.writeHead(204);
    return res.end();
  }

  // CSRF Mitigation via Origin/Referer checking for state-changing requests
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && pathname.startsWith('/api/')) {
    const reqOrigin = req.headers.origin || req.headers.referer;
    if (reqOrigin) {
      try {
        const originUrl = new URL(reqOrigin);
        if (!isAllowedCorsOrigin(originUrl.origin.toLowerCase())) {
          return sendJson(res, 403, { error: 'Forbidden cross-origin request' });
        }
      } catch (e) {
        return sendJson(res, 403, { error: 'Invalid origin header' });
      }
    }
  }

  try {

    // ---- admin management APIs (variants, inventory, dashboard, order detail) ----
    // Delegated to a dedicated module so the core server stays readable. It
    // returns true when it handled the request; otherwise we fall through.
    const handledByAdminApi = await handleAdminApi({
      req,
      res,
      pathname,
      method: req.method,
      requestUrl,
      deps: { pool, sendJson, readBody, requireAdmin, getAdminName }
    });
    if (handledByAdminApi) return;

    // ---- auth ----
    if (pathname === '/api/auth/google' && req.method === 'GET') {
      if (!checkRateLimit(req, 'google_auth', MAX_GOOGLE_AUTH_REQS, WINDOW_MS)) {
        return sendJson(res, 429, { error: 'Too many requests' });
      }
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const isLocal = requestHost === 'localhost' || requestHost === '127.0.0.1';
      const proto = isLocal ? 'http' : 'https';
      const redirectUri = `${proto}://${req.headers.host}/api/auth/google/callback`;

      // CSRF protection: bind this auth attempt to a random state value,
      // stored in a short-lived httpOnly cookie and echoed back by Google.
      const state = crypto.randomUUID();
      res.setHeader('Set-Cookie',
        `google_oauth_state=${encodeURIComponent(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
      );

      const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=email%20profile&state=${encodeURIComponent(state)}&prompt=select_account`;
      res.writeHead(302, { Location: url });
      return res.end();
    }

    if (pathname === '/api/auth/google/callback' && req.method === 'GET') {
      const code = requestUrl.searchParams.get('code');
      const returnedState = requestUrl.searchParams.get('state');
      const isLocal = requestHost === 'localhost' || requestHost === '127.0.0.1';
      const frontendUrl = isLocal ? `http://${req.headers.host}` : 'https://www.swadeshinatural.com';

      // Verify state before doing anything else, then clear the cookie either way.
      const cookies = parseCookies(req.headers.cookie);
      const expectedState = cookies.google_oauth_state;
      res.setHeader('Set-Cookie', 'google_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');

      if (!code || !returnedState || !expectedState || returnedState !== expectedState) {
        res.writeHead(302, { Location: `${frontendUrl}/login.html?error=google_auth_failed` });
        return res.end();
      }
      try {
        const proto = isLocal ? 'http' : 'https';
        const redirectUri = `${proto}://${req.headers.host}/api/auth/google/callback`;
        const tokens = await getGoogleTokens({
          code,
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          redirectUri
        });
        const profile = await getGoogleUser(tokens);

        // NOTE: unified onto the same `customers` table used by password/OTP
        // signup (previously this wrote to a separate `users` table, which
        // meant Google-authenticated customers had no row in `customers` and
        // /api/customer/profile + /api/customer/orders silently failed for them).
        let result = await pool.query(`SELECT id, name, email, picture, phone, loc FROM customers WHERE google_id = $1 OR email = $2`, [profile.id, profile.email]);
        let customer = result.rows[0];
        if (!customer) {
          const insertRes = await pool.query(
            `INSERT INTO customers (google_id, email, name, picture) VALUES ($1, $2, $3, $4) RETURNING id, name, email, picture, phone, loc`,
            [profile.id, profile.email, profile.name, profile.picture]
          );
          customer = insertRes.rows[0];
        } else {
          const updateRes = await pool.query(
            `UPDATE customers SET google_id = COALESCE(google_id, $1), name = COALESCE(NULLIF(name, ''), $2), picture = COALESCE($3, picture) WHERE id = $4 RETURNING id, name, email, picture, phone, loc`,
            [profile.id, profile.name, profile.picture, customer.id]
          );
          if (updateRes.rows[0]) customer = updateRes.rows[0];
        }

        const token = createCustomerToken({ id: customer.id, email: customer.email, name: customer.name });
        setCustomerCookie(res, token);
        res.writeHead(302, { Location: `${frontendUrl}/` });
        return res.end();
      } catch (err) {
        console.error('Google OAuth Error:', err);
        res.writeHead(302, { Location: `${frontendUrl}/login.html?error=google_auth_failed` });
        return res.end();
      }
    }

    if (pathname === '/api/customer/profile' && req.method === 'GET') {
      if (!requireCustomer(req, res)) return;
      const { rows } = await pool.query('SELECT id, name, email, phone, picture, loc, created_at FROM customers WHERE id = $1', [req.customerId]);
      if (!rows[0]) {
        return sendJson(res, 404, { error: 'Customer not found' });
      }
      return sendJson(res, 200, { user: rows[0] });
    }

    if (pathname === '/api/customer/orders' && req.method === 'GET') {
      if (!requireCustomer(req, res)) return;
      const orders = await fetchOrdersForCustomer(req.customerId);
      return sendJson(res, 200, { orders });
    }
    if (pathname === '/api/login' && req.method === 'POST') {
      const body = await readBody(req);
      // Admin login attempt when username provided
      if (body && body.username !== undefined) {
        if (!isOwnerPortal(req)) return sendJson(res, 404, { error: 'Not found' });
        if (!checkRateLimit(req, 'auth', MAX_AUTH_REQS, WINDOW_MS)) {
          return sendJson(res, 429, { error: 'Too many requests' });
        }
        if (String(body.username || '') === adminUsername && String(body.password || '') === adminPassword) {
          const token = createSession(adminUsername);
          setSessionCookie(res, token);
          return sendJson(res, 200, { ok: true, user: { username: adminUsername } });
        }
        return sendJson(res, 401, { error: 'Invalid username or password' });
      }
      // Customer login - identifier (email or phone) and password
      const { identifier, password } = body;
      if (!identifier || !password) {
        return sendJson(res, 400, { error: 'Identifier and password required' });
      }
      const result = await pool.query(
        `SELECT * FROM customers WHERE email = $1 OR phone = $1`,
        [identifier]
      );
      const user = result.rows[0];
      if (!user) return sendJson(res, 401, { error: 'Invalid credentials' });
      const pwdOk = await verifyPassword(password, user.password_hash);
      if (!pwdOk) return sendJson(res, 401, { error: 'Invalid credentials' });
      // generate OTP
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
      await pool.query(`INSERT INTO otps (phone, code, expires_at) VALUES ($1,$2,$3) ON CONFLICT (phone) DO UPDATE SET code=$2, expires_at=$3`,
        [user.phone, otp, expiresAt]
      );
      return sendJson(res, 200, { ok: true, needOtp: true, userId: user.id });
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
      // Customer-portal requests: return 404 so the endpoint is invisible.
      if (isCustomerPortal(req)) return sendJson(res, 404, { error: 'Not found' });
      const cookies = parseCookies(req.headers.cookie);
      // Admin logout – clear session and cookie
      if (cookies.swadeshi_admin_session) {
        sessions.delete(cookies.swadeshi_admin_session);
      }
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true });
    }

    // ---- bootstrap ----
    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      if (!requireAdmin(req, res)) return;
      await ensureCategoriesTable();
      const [products, orders, customers, categories] = await Promise.all([
        fetchAllProducts(),
        fetchAllOrders(),
        fetchAllCustomers(),
        fetchAllCategories()
      ]);
      // The admin catalogue lists one row per pack size, so attach the variants
      // (with their admin-only cost) before sending the payload.
      await attachActiveVariants(products, { includeCost: true });
      return sendJson(res, 200, { products, orders, customers, categories });
    }

    // ---- payments ----
    if (pathname === '/api/payments' && req.method === 'GET') {
      if (!requireAdmin(req, res)) return;
      await ensurePaymentIntentsTable();
      const { rows } = await pool.query('SELECT * FROM payment_intents ORDER BY created_at DESC');
      return sendJson(res, 200, rows);
    }

    // ---- categories ----
    // Public list — the storefront nav bar and mobile drawer read this so any
    // category the admin adds/removes shows up for customers automatically.
    if (pathname === '/api/categories' && req.method === 'GET') {
      await ensureCategoriesTable();
      const categories = (await fetchAllCategories()).filter((c) => c.active !== false);
      return sendJson(res, 200, categories);
    }

    // ---- google reviews (public storefront) ----
    // Real reviews from the Google Business Profile via the Places API (New).
    // Cached in memory to stay within quota. Falls back to configured:false so
    // the storefront can show its built-in reviews when not yet set up.
    if (pathname === '/api/reviews' && req.method === 'GET') {
      try {
        return sendJson(res, 200, await fetchGoogleReviews());
      } catch (error) {
        console.error('[reviews] could not load Google reviews:', error.message || error);
        return sendJson(res, 200, { configured: false, reviews: [], error: 'fetch_failed', mapsUrl: GOOGLE_MAPS_SEARCH_URL });
      }
    }

    // ---- events (public storefront) ----
    // The events page reads this so anything the admin publishes shows up
    // automatically. Events whose date has already passed are grouped under
    // "past", so the storefront only promotes upcoming events.
    if (pathname === '/api/events' && req.method === 'GET') {
      await ensureAdminSchema();
      const { rows } = await pool.query(
        `SELECT id, title, category, to_char(event_date, 'YYYY-MM-DD') AS event_date,
                start_time, end_time, venue, description, event_link
           FROM events
          WHERE published = true
          ORDER BY event_date ASC, start_time ASC`
      );
      const ids = rows.map((r) => r.id);
      const postersByEvent = {};
      if (ids.length) {
        const pres = await pool.query(
          `SELECT event_id, image_url FROM event_posters
            WHERE event_id = ANY($1::int[]) ORDER BY sort_order ASC, id ASC`,
          [ids]
        );
        pres.rows.forEach((p) => {
          (postersByEvent[p.event_id] = postersByEvent[p.event_id] || []).push(p.image_url);
        });
      }
      const now = new Date();
      const today = now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' +
        String(now.getDate()).padStart(2, '0');
      const upcoming = [];
      const past = [];
      rows.forEach((r) => {
        const ev = {
          id: r.id,
          title: r.title,
          category: r.category || 'community',
          date: r.event_date,
          startTime: r.start_time || '',
          endTime: r.end_time || '',
          venue: r.venue || '',
          description: r.description || '',
          link: r.event_link || '',
          posters: postersByEvent[r.id] || []
        };
        (ev.date >= today ? upcoming : past).push(ev);
      });
      return sendJson(res, 200, { ok: true, today, upcoming, past });
    }

    // In-page event registration (Name / Email / Phone / Gender).
    if (pathname.startsWith('/api/events/') && pathname.endsWith('/register') && req.method === 'POST') {
      if (!checkRateLimit(req, 'event_register', MAX_EVENT_REQS, WINDOW_MS)) {
        return sendJson(res, 429, { error: 'Too many requests. Please try again later.' });
      }
      await ensureAdminSchema();
      const eventId = Number(pathname.slice('/api/events/'.length, -'/register'.length));
      if (!Number.isInteger(eventId) || eventId <= 0) {
        return sendJson(res, 400, { error: 'Invalid event.' });
      }
      const body = await readBody(req);
      const name = String((body && body.name) || '').trim();
      const email = String((body && body.email) || '').trim();
      const phone = String((body && body.phone) || '').trim();
      const gender = String((body && body.gender) || '').trim();
      if (name.split(/\s+/).filter(Boolean).length < 1 || name.length < 2) {
        return sendJson(res, 400, { error: 'Please enter your full name.' });
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
      }
      if (phone.replace(/\D/g, '').length < 10) {
        return sendJson(res, 400, { error: 'Please enter a valid phone number.' });
      }
      if (!['Male', 'Female', 'Other'].includes(gender)) {
        return sendJson(res, 400, { error: 'Please select a gender.' });
      }
      const ev = await pool.query('SELECT id FROM events WHERE id = $1 AND published = true', [eventId]);
      if (!ev.rows[0]) {
        return sendJson(res, 404, { error: 'Event not found.' });
      }
      await pool.query(
        `INSERT INTO event_registrations (event_id, name, email, phone, gender)
         VALUES ($1,$2,$3,$4,$5)`,
        [eventId, name, email, phone, gender]
      );
      return sendJson(res, 201, { ok: true });
    }

    if (pathname === '/api/categories' && req.method === 'POST') {
      if (!requireAdmin(req, res)) return;
      await ensureCategoriesTable();
      const body = await readBody(req);
      if (!String((body && body.label) || '').trim()) {
        return sendJson(res, 400, { error: 'label is required' });
      }
      const category = await upsertCategory(body);
      return sendJson(res, 200, { ok: true, category });
    }

    if (pathname.startsWith('/api/categories/') && req.method === 'PUT') {
      if (!requireAdmin(req, res)) return;
      await ensureCategoriesTable();
      const id = decodeURIComponent(pathname.split('/').pop());
      const body = await readBody(req);
      const category = await upsertCategory({ ...body, id });
      return sendJson(res, 200, { ok: true, category });
    }

    if (pathname.startsWith('/api/categories/') && req.method === 'DELETE') {
      if (!requireAdmin(req, res)) return;
      await ensureCategoriesTable();
      const id = decodeURIComponent(pathname.split('/').pop());
      await deleteCategory(id);
      return sendJson(res, 200, { ok: true });
    }

    // ---- products ----
    if (pathname === '/api/products' && req.method === 'GET') {
      const products = await fetchAllProducts();
      await attachActiveVariants(products);
      return sendJson(res, 200, products);
    }
    if (pathname === "/api/payment/create-order" && req.method === "POST") {
      if (!checkRateLimit(req, 'order', MAX_ORDER_REQS, WINDOW_MS)) {
        return sendJson(res, 429, { error: 'Too many requests' });
      }
      if (!requireCustomer(req, res)) return;
      try {
        await ensurePaymentIntentsTable();
        const body = await readBody(req);

        // Amount is never taken from the client — it's computed from the
        // products table so a tampered "amount" in the request can't
        // create an under-priced Razorpay order.
        const availability = await validateOrderItemsAvailability(body.itemDetails);
        if (!availability.ok) {
          return sendJson(res, 409, {
            error: availability.error || 'Some items are out of stock.',
            unavailableItems: availability.unavailableItems || []
          });
        }
        if (!availability.serverAmount || availability.serverAmount <= 0) {
          return sendJson(res, 400, { error: 'Order amount must be greater than zero.' });
        }

        const amountPaise = Math.round(availability.serverAmount * 100);
        const customerId = req.customerId;

        const order = await razorpay.orders.create({
          amount: amountPaise,
          currency: "INR",
          receipt: "order_" + Date.now()
        });

        await pool.query(
          `INSERT INTO payment_intents (razorpay_order_id, amount_paise, item_details, customer_id)
           VALUES ($1, $2, $3, $4)`,
          [order.id, amountPaise, JSON.stringify(availability.pricedItems), customerId]
        );

        return sendJson(res, 200, order);

      } catch (err) {
        console.error("RAZORPAY ERROR:", err);
        return sendJson(res, 500, { error: 'Payment processing error' });
      }
    }
    // Public: exposes ONLY the Razorpay key_id (safe client-side; the secret
    // never leaves the server). The storefront reads this so the checkout key
    // always matches the key the backend creates and verifies orders with —
    // which means switching test → live is a backend env change alone.
    if (pathname === '/api/payment/config' && req.method === 'GET') {
      const keyId = String(process.env.RAZORPAY_KEY_ID || '');
      return sendJson(res, 200, {
        keyId,
        mode: keyId.startsWith('rzp_live_') ? 'live' : 'test'
      });
    }
    if (pathname === '/api/products/bulk' && req.method === 'PUT') {
      if (!requireAdmin(req, res)) return;
      const body = await readBody(req);
      if (!Array.isArray(body.products)) {
        return sendJson(res, 400, { error: 'products array is required' });
      }
      const normalizedList = body.products.map(normalizeProduct);
      await replaceAllProducts(normalizedList);
      return sendJson(res, 200, { ok: true, products: normalizedList });
    }

    if (pathname === '/api/products' && req.method === 'POST') {
      if (!requireAdmin(req, res)) return;
      const body = await readBody(req);
      const normalized = normalizeProduct(body);
      await upsertProduct(normalized);
      if (Array.isArray(body.variants)) await syncProductVariants(normalized.id, body.variants);
      const saved = await fetchProductById(normalized.id);
      return sendJson(res, 200, { ok: true, product: saved });
    }

    if (pathname.startsWith('/api/products/') && req.method === 'PUT') {
      if (!requireAdmin(req, res)) return;
      const id = decodeURIComponent(pathname.split('/').pop());
      const body = await readBody(req);
      const product = normalizeProduct({ ...body, id });
      await upsertProduct(product);
      if (Array.isArray(body.variants)) await syncProductVariants(id, body.variants);
      const saved = await fetchProductById(id);
      return sendJson(res, 200, { ok: true, product: saved });
    }

    if (pathname.startsWith('/api/products/') && req.method === 'DELETE') {
      if (!requireAdmin(req, res)) return;
      const id = decodeURIComponent(pathname.split('/').pop());
      await deleteProduct(id);
      return sendJson(res, 200, { ok: true });
    }

    // ---- orders ----
    if (pathname === '/api/orders' && req.method === 'POST') {
      if (!checkRateLimit(req, 'order', MAX_ORDER_REQS, WINDOW_MS)) {
        return sendJson(res, 429, { error: 'Too many requests' });
      }
      if (!requireCustomer(req, res)) return;
      await ensurePaymentIntentsTable();
      const body = await readBody(req);
      const customerId = req.customerId;

      // ---- delivery details validation: strictly required ----
      const customerName = String(body.customer || body.customer_name || body.name || '').trim();
      if (customerName.split(/\s+/).filter(Boolean).length < 2) {
        return sendJson(res, 400, { error: 'Please enter your full name (first and last name).' });
      }
      const customerPhone = String(body.customerPhone || body.customer_phone || body.phone || '').trim();
      const phoneDigits = customerPhone.replace(/\D/g, '');
      if (phoneDigits.length < 10) {
        return sendJson(res, 400, { error: 'Please enter a valid phone number (at least 10 digits).' });
      }
      const address = String(body.address || body.locality || '').trim();
      if (address.length < 5) {
        return sendJson(res, 400, { error: 'Please enter a complete delivery address with PIN code.' });
      }

      // ---- Cash on Delivery: no gateway step. The order is recorded with the
      //      payment left pending until the courier collects it. Amount and
      //      prices are still computed server-side from the products table. ----
      const requestedMethod = String(body.paymentMethod || body.payment_method || '').trim();
      if (requestedMethod.toUpperCase() === 'COD') {
        const codAvailability = await validateOrderItemsAvailability(body.itemDetails);
        if (!codAvailability.ok) {
          return sendJson(res, 409, {
            error: codAvailability.error || 'Some items are out of stock.',
            unavailableItems: codAvailability.unavailableItems || []
          });
        }
        if (!codAvailability.serverAmount || codAvailability.serverAmount <= 0) {
          return sendJson(res, 400, { error: 'Order amount must be greater than zero.' });
        }
        const codItems = codAvailability.pricedItems;

        const codClient = await pool.connect();
        try {
          await codClient.query('BEGIN');
          for (const item of codItems) {
            const prodRes = await codClient.query(
              `SELECT stock, active FROM products WHERE id = $1 FOR UPDATE`,
              [item.id]
            );
            const prod = prodRes.rows[0];
            if (!prod || prod.active === false || Number(prod.stock || 0) < Number(item.quantity || 1)) {
              await codClient.query('ROLLBACK');
              return sendJson(res, 409, { error: `Item ${item.name || item.id} is out of stock.` });
            }
            await codClient.query(
              `UPDATE products SET stock = stock - $1 WHERE id = $2`,
              [Number(item.quantity || 1), item.id]
            );
            // Keep the purchased pack size in lockstep with the product aggregate.
            if (item.variantSku) {
              await codClient.query(
                `UPDATE product_variants SET stock = GREATEST(stock - $1, 0), updated_at = now()
                 WHERE sku = $2`,
                [Number(item.quantity || 1), item.variantSku]
              );
            } else {
              await codClient.query(
                `UPDATE product_variants SET stock = GREATEST(stock - $1, 0), updated_at = now()
                 WHERE product_id = $2 AND is_default = true`,
                [Number(item.quantity || 1), item.id]
              );
            }
          }

          const codOrderId = `SWD-${Date.now().toString().slice(-6)}`;
          const codOrderRes = await codClient.query(
            `INSERT INTO orders
               (id, customer, customer_phone, customer_email, locality, address, notes,
                items, item_details, amount, payment_status, status, created_at, user_id,
                payment_method)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Pending','Placed',now(),$11,'COD')
             RETURNING *`,
            [
              codOrderId,
              customerName,
              customerPhone,
              String(body.customerEmail || body.customer_email || body.email || '').trim(),
              String(body.locality || address.split(',')[0] || '').trim(),
              address,
              String(body.notes || '').trim(),
              codItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
              JSON.stringify(codItems),
              codAvailability.serverAmount,
              customerId
            ]
          );

          await codClient.query(
            `INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, note)
             VALUES ($1, NULL, 'Placed', 'system', 'Order placed with Cash on Delivery.')`,
            [codOrderId]
          );

          await codClient.query('COMMIT');
          return sendJson(res, 201, { ok: true, order: publicOrder(rowToOrder(codOrderRes.rows[0])) });
        } catch (codErr) {
          await codClient.query('ROLLBACK');
          console.error('COD order placement transaction failed:', codErr);
          return sendJson(res, 500, { error: 'Failed to place order.' });
        } finally {
          codClient.release();
        }
      }

      // ---- payment must be verified server-side via HMAC signature and gateway check ----
      const razorpay_order_id = String(body.razorpay_order_id || '').trim();
      const razorpay_payment_id = String(body.razorpay_payment_id || '').trim();
      const razorpay_signature = String(body.razorpay_signature || '').trim();
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return sendJson(res, 400, { error: 'Payment verification is required to place an order.' });
      }

      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      const expectedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');
      const signatureValid =
        expectedSignature.length === razorpay_signature.length &&
        crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(razorpay_signature));
      if (!signatureValid) {
        return sendJson(res, 400, { error: 'Payment could not be verified (invalid HMAC signature).' });
      }

      // Confirm the payment with Razorpay itself
      try {
        const payment = await razorpay.payments.fetch(razorpay_payment_id);
        if (
          payment.order_id !== razorpay_order_id ||
          !['captured', 'authorized'].includes(payment.status)
        ) {
          return sendJson(res, 400, { error: 'Payment could not be verified with gateway.' });
        }
      } catch (err) {
        console.error('Razorpay payment fetch failed:', err);
        return sendJson(res, 400, { error: 'Payment could not be verified with gateway.' });
      }

      // ---- atomic database transaction for stock deduction & order creation ----
      const dbClient = await pool.connect();
      try {
        await dbClient.query('BEGIN');

        const intentRes = await dbClient.query(
          `SELECT * FROM payment_intents WHERE razorpay_order_id = $1 FOR UPDATE`,
          [razorpay_order_id]
        );
        const intent = intentRes.rows[0];
        if (!intent) {
          await dbClient.query('ROLLBACK');
          return sendJson(res, 400, { error: 'Payment session not found.' });
        }
        if (intent.used) {
          await dbClient.query('ROLLBACK');
          return sendJson(res, 409, { error: 'This payment has already been used to place an order.' });
        }
        if (intent.customer_id && String(intent.customer_id) !== String(customerId)) {
          await dbClient.query('ROLLBACK');
          return sendJson(res, 403, { error: 'This payment does not belong to the logged-in customer.' });
        }

        // Atomically claim the intent
        await dbClient.query(
          `UPDATE payment_intents SET used = true WHERE razorpay_order_id = $1`,
          [razorpay_order_id]
        );

        // Re-check and decrement stock
        const pricedItems = intent.item_details || [];
        for (const item of pricedItems) {
          const prodRes = await dbClient.query(
            `SELECT stock, active FROM products WHERE id = $1 FOR UPDATE`,
            [item.id]
          );
          const prod = prodRes.rows[0];
          if (!prod || prod.active === false || Number(prod.stock || 0) < Number(item.quantity || 1)) {
            await dbClient.query('ROLLBACK');
            return sendJson(res, 409, { error: `Item ${item.name || item.id} is out of stock.` });
          }
          await dbClient.query(
            `UPDATE products SET stock = stock - $1 WHERE id = $2`,
            [Number(item.quantity || 1), item.id]
          );
          // Keep the purchased pack size in lockstep with the product aggregate
          // so a later variant sync cannot re-inflate the stock.
          if (item.variantSku) {
            await dbClient.query(
              `UPDATE product_variants SET stock = GREATEST(stock - $1, 0), updated_at = now()
               WHERE sku = $2`,
              [Number(item.quantity || 1), item.variantSku]
            );
          } else {
            await dbClient.query(
              `UPDATE product_variants SET stock = GREATEST(stock - $1, 0), updated_at = now()
               WHERE product_id = $2 AND is_default = true`,
              [Number(item.quantity || 1), item.id]
            );
          }
        }

        const orderId = `SWD-${Date.now().toString().slice(-6)}`;
        const orderRes = await dbClient.query(
          `INSERT INTO orders
             (id, customer, customer_phone, customer_email, locality, address, notes,
              items, item_details, amount, payment_status, status, created_at, user_id,
              payment_method, razorpay_payment_id, razorpay_order_id, payment_captured_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Completed','Confirmed',now(),$11,
                   'Razorpay',$12,$13,now())
           RETURNING *`,
          [
            orderId,
            customerName,
            customerPhone,
            String(body.customerEmail || body.customer_email || body.email || '').trim(),
            String(body.locality || address.split(',')[0] || '').trim(),
            address,
            String(body.notes || '').trim(),
            pricedItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
            JSON.stringify(pricedItems),
            Number(intent.amount_paise) / 100,
            customerId,
            razorpay_payment_id,
            razorpay_order_id
          ]
        );

        // Seed the order timeline so the admin always sees an origin entry.
        await dbClient.query(
          `INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, note)
           VALUES ($1, NULL, 'Confirmed', 'system', 'Order placed; payment verified with Razorpay.')`,
          [orderId]
        );

        await dbClient.query('COMMIT');
        return sendJson(res, 201, { ok: true, order: publicOrder(rowToOrder(orderRes.rows[0])) });
      } catch (dbErr) {
        await dbClient.query('ROLLBACK');
        console.error('Order placement transaction failed:', dbErr);
        return sendJson(res, 500, { error: 'Failed to place order.' });
      } finally {
        dbClient.release();
      }
    }

    if (pathname === '/api/orders/track' && req.method === 'GET') {
      if (!requireCustomer(req, res)) return;
      const orders = await fetchOrdersForCustomer(req.customerId);
      return sendJson(res, 200, { ok: true, orders });
    }

    if (pathname === '/api/orders' && req.method === 'GET') {
      if (!requireAdmin(req, res)) return;
      const orders = await fetchAllOrders();
      return sendJson(res, 200, orders);
    }

  if (pathname.startsWith('/api/orders/') && req.method === 'PATCH' && !pathname.endsWith('/notes')) {
    if (!requireAdmin(req, res)) return;
    const id = decodeURIComponent(pathname.split('/').pop());
    const body = await readBody(req);

    const { rows } = await pool.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (!rows[0]) return sendJson(res, 404, { ok: false, error: 'Order not found' });

    const existing = rows[0];
    const oldStatus = normalizeStatus(existing.status);
    const newStatus = body.status != null ? normalizeStatus(body.status) : oldStatus;
    const admin = getAdminName(req);

    // Enforce a forward-only lifecycle; cancellation is always permitted.
    if (newStatus !== oldStatus) {
      const check = canTransition(oldStatus, newStatus);
      if (!check.ok) return sendJson(res, 409, { ok: false, error: check.error });
    }

    let cancelledAt = existing.cancelled_at;
    let cancelledBy = existing.cancelled_by;
    let dispatchedAt = existing.dispatched_at;
    let deliveredAt = existing.delivered_at;
    const nowIso = new Date().toISOString();
    if (newStatus === 'Cancelled' && oldStatus !== 'Cancelled') { cancelledAt = nowIso; cancelledBy = admin; }
    if (newStatus === 'Shipped' && !dispatchedAt) dispatchedAt = nowIso;
    if (newStatus === 'Delivered' && !deliveredAt) deliveredAt = nowIso;

    const { rows: updatedRows } = await pool.query(
      `UPDATE orders SET
         status = $2,
         payment_status = $3,
         payment_method = $4,
         shipping_partner = $5,
         tracking_number = $6,
         tracking_url = $7,
         cancelled_at = $8,
         cancelled_by = $9,
         dispatched_at = $10,
         delivered_at = $11
       WHERE id = $1 RETURNING *`,
      [
        id, newStatus,
        body.paymentStatus != null ? String(body.paymentStatus) : existing.payment_status,
        body.paymentMethod != null ? String(body.paymentMethod) : existing.payment_method,
        body.shippingPartner != null ? String(body.shippingPartner) : existing.shipping_partner,
        body.trackingNumber != null ? String(body.trackingNumber) : existing.tracking_number,
        body.trackingUrl != null ? String(body.trackingUrl) : existing.tracking_url,
        cancelledAt, cancelledBy, dispatchedAt, deliveredAt
      ]
    );

    // Restore stock when an order is cancelled so inventory stays truthful.
    if (newStatus === 'Cancelled' && oldStatus !== 'Cancelled') {
      for (const item of (existing.item_details || [])) {
        try {
          await adjustStock(String(item.id), {
            mode: 'increase',
            quantity: Number(item.quantity) || 0,
            reason: `Stock restored on cancellation of order ${id}`,
            type: 'cancellation',
            reference: id,
            admin
          });
        } catch (e) {
          console.error('Stock restore failed for', item.id, e.message);
        }
      }
    }

    if (newStatus !== oldStatus) {
      await recordStatusChange(pool, id, oldStatus, newStatus, admin, body.note || null);
    }

    return sendJson(res, 200, { ok: true, order: rowToOrder(updatedRows[0]) });
  }
    // ---- customers ----
    if (pathname === '/api/customers' && req.method === 'GET') {
      if (!requireAdmin(req, res)) return;
      const customers = await fetchAllCustomers();
      return sendJson(res, 200, customers);
    }

    // ---- static / admin / login ----
    //
    // Customer portal  (yourdomain.com)       — admin routes are fully invisible.
    //   /admin  and /admin.html → 302 to /
    //   /login  and /login.html → 302 to /
    //   /api/login, /api/logout → 404 (handled above)
    //
    // Owner portal (owner.yourdomain.com) — full admin panel with session auth.
    if (pathname === '/admin' || pathname === '/admin.html') {
      if (isCustomerPortal(req)) {
        res.writeHead(302, { Location: '/' });
        return res.end();
      }
      if (!requireAdmin(req, res)) return;
      return serveStatic(req, res, '/admin.html');
    }

    if (pathname === '/login' || pathname === '/login.html') {
    return serveStatic(req, res, '/login.html');
    }

    // ------------------- Customer Auth API -------------------
    // Register new customer
    if (pathname === '/api/register' && req.method === 'POST') {
      if (!checkRateLimit(req, 'auth', MAX_AUTH_REQS, WINDOW_MS)) {
        return sendJson(res, 429, { error: 'Too many requests' });
      }
      const body = await readBody(req);
      const { email, phone, password, name } = body;
      if (!password || !(email || phone)) {
        return sendJson(res, 400, { error: 'Password and at least email or phone required' });
      }
      // Validate password strength (min 8 chars, upper, lower, digit, special)
      const pwdRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,}$/;
      if (!pwdRegex.test(password)) {
        return sendJson(res, 400, { error: 'Weak password. Must meet policy.' });
      }
      const passwordHash = await hashPassword(password);
      // Insert into DB
      const { rows } = await pool.query(
        `INSERT INTO customers (email, phone, password_hash, name) VALUES ($1,$2,$3,$4) RETURNING id, email, phone, name`,
        [email || null, phone || null, passwordHash, name || null]
      );
      const newUser = rows[0];
      const token = createCustomerToken({ id: newUser.id, email: newUser.email, name: newUser.name });
      setCustomerCookie(res, token);
      return sendJson(res, 201, { ok: true, user: newUser });
    }

    // (Removed duplicate login handling – merged into earlier block)

    // Verify OTP - step 2
    if (pathname === '/api/verify-otp' && req.method === 'POST') {
      if (!checkRateLimit(req, 'auth', MAX_AUTH_REQS, WINDOW_MS)) {
        return sendJson(res, 429, { error: 'Too many requests' });
      }
      const body = await readBody(req);
      const { userId, otp } = body;
      if (!userId || !otp) return sendJson(res, 400, { error: 'userId and otp required' });
      const otpRes = await pool.query(`SELECT * FROM otps WHERE phone = (SELECT phone FROM customers WHERE id = $1) AND code = $2 AND expires_at > now()`,
        [userId, otp]
      );
      if (otpRes.rowCount === 0) return sendJson(res, 400, { error: 'Invalid or expired OTP' });
      // OTP valid, delete it
      await pool.query(`DELETE FROM otps WHERE phone = (SELECT phone FROM customers WHERE id = $1)`, [userId]);
      const custRes = await pool.query('SELECT id, email, name FROM customers WHERE id = $1', [userId]);
      const cust = custRes.rows[0] || { id: userId };
      const token = createCustomerToken({ id: cust.id, email: cust.email, name: cust.name });
      setCustomerCookie(res, token);
      return sendJson(res, 200, { ok: true });
    }

    // Customer logout
    if (pathname === '/api/customer/logout' && req.method === 'POST') {
      clearCustomerCookie(res);
      return sendJson(res, 200, { ok: true });
    }

    // -----------------------------------------------------------------------
    // WHATSAPP WEBHOOK
    // -----------------------------------------------------------------------
    const normalizedPath = pathname.replace(/\/$/, '');
    if (normalizedPath === '/api/whatsapp') {
      console.log(`[WhatsApp] Incoming ${req.method} request. Path: ${pathname}`);
      if (req.method === 'GET') {
        // Webhook Verification for Meta
        const mode = requestUrl.searchParams.get('hub.mode');
        const token = requestUrl.searchParams.get('hub.verify_token');
        const challenge = requestUrl.searchParams.get('hub.challenge');

        console.log(`[WhatsApp] Verification attempt. Mode: ${mode}, Token: ${token}`);

        if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
          console.log('[WhatsApp] Webhook verified successfully');
          return sendText(res, 200, challenge);
        } else {
          console.error(`[WhatsApp] Verification failed. Expected: ${process.env.WHATSAPP_VERIFY_TOKEN}, Received: ${token}`);
          return sendJson(res, 403, { error: 'Forbidden' });
        }
      }

      if (req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', async () => {
          try {
            const payload = JSON.parse(body);
            // Process the webhook asynchronously
            handleWhatsAppWebhook(payload).catch(err => {
              console.error('[WhatsApp] Processing error:', err);
            });
            // Return 200 immediately to acknowledge receipt (idempotency handled in bot)
            res.writeHead(200);
            res.end();
          } catch (err) {
            console.error('[WhatsApp] Webhook parse error:', err);
            if (!res.writableEnded) {
              sendJson(res, 400, { error: 'Invalid payload' });
            }
          }
        });
        return;
      }
    }

    // Public storefront: the homepage, events page, privacy policy, data
    // deletion page and static assets are viewable without logging in.
    if (pathname === '/privacy-policy' || pathname === '/privacy-policy.html') {
      return serveStatic(req, res, '/privacy-policy.html');
    }

    if (pathname === '/data-deletion' || pathname === '/data-deletion.html') {
      return serveStatic(req, res, '/data-deletion.html');
    }

    if (pathname === '/' || pathname === '/index.html' ||
        pathname === '/events.html' || pathname.startsWith('/images/')) {
      return serveStatic(req, res, pathname);
    }

    // Informational pages reachable from the storefront navigation.
    if (pathname === '/about' || pathname === '/about.html') {
      return serveStatic(req, res, '/about.html');
    }

    if (pathname === '/achievements' || pathname === '/achievements.html') {
      return serveStatic(req, res, '/achievements.html');
    }

    if (pathname === '/goals' || pathname === '/goals.html') {
      return serveStatic(req, res, '/goals.html');
    }

    // "All Items" catalogue: a mode of the storefront (index.html reads the
    // /all-items path and renders only the filterable catalogue grid).
    if (pathname === '/all-items' || pathname === '/all-items.html') {
      return serveStatic(req, res, '/index.html');
    }

    // Account-specific pages still require a customer session.
    // (requireCustomer redirects to /login.html and returns false when absent.)
    if (pathname === '/profile.html') {
      if (!requireCustomer(req, res)) return;
      return serveStatic(req, res, pathname);
    }

    // Protect any other admin static assets (e.g., CSS, JS) under /admin/*
    if (pathname.startsWith('/admin/')) {
      if (!requireAdmin(req, res)) return;
    }

    return serveStatic(req, res, pathname);
  } catch (error) {
    if (error.status) {
      return sendJson(res, error.status, { error: error.message });
    }
    console.error('Unhandled Server Error:', error.stack || error);
    return sendJson(res, 500, { error: 'Internal Server Error' });
  }
});

async function ensureWhatsAppSessionsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_sessions (
      phone_number      TEXT PRIMARY KEY,
      language          TEXT,
      state             TEXT,
      last_category     TEXT,
      last_product_id   TEXT,
      pagination_offset INTEGER DEFAULT 0,
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

server.listen(port, () => {
  console.log(`Swadeshi server running at http://localhost:${port}`);
  ensurePaymentIntentsTable().catch(err => console.error('Payment migration failed:', err));
  ensureWhatsAppSessionsTable().catch(err => console.error('WhatsApp migration failed:', err));
  ensureCategoriesTable().catch(err => console.error('Categories migration failed:', err));
  ensureAdminSchema().catch(err => console.error('Admin schema migration failed:', err));
});
/**
 * ============================================================
 * Swadeshi Natural Products — Admin API (Phase 1)
 * ============================================================
 *
 * A single, self-contained module that adds the admin-only endpoints the
 * upgraded panel needs, without touching the existing storefront/checkout
 * routes. It exports:
 *
 *   ORDER_STATUSES        canonical fulfilment status list
 *   normalizeStatus()     maps legacy values (Paid/COD/Dispatched) to canonical
 *   statusRank()          numeric rank used to prevent backwards transitions
 *   isTerminalStatus()    true for Cancelled
 *   recordStatusChange()  writes an order_status_history row
 *   adjustStock()         transactional stock change + movement record
 *   handleAdminApi()      dispatcher; returns true when it handled the request
 *
 * All monetary/stock writes run inside transactions and every stock change
 * is paired with a stock_movements audit row.
 */

'use strict';

const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const { ensureAdminSchema } = require('./admin-schema');

// Where uploaded event posters are written. Served back as '/images/events/<file>'
// by the existing static handler (frontend/ is a static root).
const EVENT_POSTER_DIR = path.join(__dirname, '..', 'frontend', 'images', 'events');

// Where uploaded product images are written. Served back as '/images/products/<file>'.
const PRODUCT_IMAGE_DIR = path.join(__dirname, '..', 'frontend', 'images', 'products');

const EVENT_CATEGORIES = ['workshop', 'yoga', 'natural', 'community'];
const MAX_POSTER_BYTES = 8 * 1024 * 1024;

const ORDER_STATUSES = [
  'Placed',
  'Confirmed',
  'Processing',
  'Ready for Dispatch',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled'
];

const STATUS_RANK = {
  'Placed': 1,
  'Confirmed': 2,
  'Processing': 3,
  'Ready for Dispatch': 4,
  'Shipped': 5,
  'Out for Delivery': 6,
  'Delivered': 7
};

// Legacy storefront/admin statuses → canonical lifecycle.
const STATUS_ALIASES = {
  'cod': 'Placed',
  'pending': 'Placed',
  'placed': 'Placed',
  'paid': 'Confirmed',
  'confirmed': 'Confirmed',
  'processing': 'Processing',
  'ready for dispatch': 'Ready for Dispatch',
  'ready_to_dispatch': 'Ready for Dispatch',
  'dispatched': 'Shipped',
  'shipped': 'Shipped',
  'out for delivery': 'Out for Delivery',
  'delivered': 'Delivered',
  'cancelled': 'Cancelled',
  'canceled': 'Cancelled'
};

function normalizeStatus(value) {
  const raw = String(value || '').trim();
  if (!raw) return 'Placed';
  const alias = STATUS_ALIASES[raw.toLowerCase()];
  return alias || raw;
}

function statusRank(value) {
  const canonical = normalizeStatus(value);
  return STATUS_RANK[canonical] || 0;
}

function isTerminalStatus(value) {
  return normalizeStatus(value) === 'Cancelled';
}

/**
 * Validate a transition. Returns { ok, error }.
 * Rules:
 *  - Cancelled is terminal (no further moves).
 *  - Any non-terminal status may move to Cancelled.
 *  - Otherwise the rank may not decrease (no moving backwards).
 */
function canTransition(oldValue, newValue, opts) {
  const from = normalizeStatus(oldValue);
  const to = normalizeStatus(newValue);
  const allowSame = opts && opts.allowSame;
  if (from === to) return allowSame ? { ok: true } : { ok: false, error: 'Status is unchanged.' };
  if (from === 'Cancelled') return { ok: false, error: 'Cancelled orders cannot be moved to another status.' };
  if (to === 'Cancelled') return { ok: true };
  const fromRank = statusRank(from);
  const toRank = statusRank(to);
  if (fromRank && toRank && toRank < fromRank) {
    return { ok: false, error: `Order cannot move backwards from ${from} to ${to}.` };
  }
  return { ok: true };
}

/**
 * Append an entry to the order activity timeline.
 * Never throws for a missing order reference — history is best-effort audit.
 */
async function recordStatusChange(db, orderId, oldStatus, newStatus, admin, note) {
  await db.query(
    `INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, note)
     VALUES ($1,$2,$3,$4,$5)`,
    [orderId, normalizeStatus(oldStatus), normalizeStatus(newStatus), admin || null, note || null]
  );
}

/**
 * Transactional stock change for a product (and optionally a variant).
 * Writes a stock_movements audit row. Never overwrites stock silently.
 *
 * mode: 'increase' | 'decrease' | 'set'
 * Returns { ok, prevQty, newQty } — throws on invalid input.
 */
async function adjustStock(productId, opts) {
  const pool = require('./db');
  const { variantId = null, mode = 'increase', quantity, reason = '', type = 'manual', reference = null, admin = null } = opts || {};
  const qty = Math.floor(Number(quantity));
  if (!productId) throw Object.assign(new Error('productId is required'), { status: 400 });
  if (!Number.isFinite(qty) || qty < 0) throw Object.assign(new Error('quantity must be a non-negative number'), { status: 400 });
  if (!['increase', 'decrease', 'set'].includes(mode)) throw Object.assign(new Error('invalid adjustment mode'), { status: 400 });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the product row so concurrent adjustments cannot interleave.
    const prodRes = await client.query('SELECT id, stock FROM products WHERE id = $1 FOR UPDATE', [productId]);
    const product = prodRes.rows[0];
    if (!product) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Product not found'), { status: 404 });
    }

    let variant = null;
    let prevQty;
    if (variantId) {
      const vRes = await client.query('SELECT id, stock FROM product_variants WHERE id = $1 AND product_id = $2 FOR UPDATE', [variantId, productId]);
      variant = vRes.rows[0];
      if (!variant) {
        await client.query('ROLLBACK');
        throw Object.assign(new Error('Variant not found'), { status: 404 });
      }
      prevQty = Number(variant.stock || 0);
    } else {
      prevQty = Number(product.stock || 0);
    }

    let nextQty;
    if (mode === 'set') nextQty = qty;
    else if (mode === 'increase') nextQty = prevQty + qty;
    else nextQty = prevQty - qty;

    if (nextQty < 0) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Adjustment would make stock negative.'), { status: 400 });
    }

    const delta = nextQty - prevQty;

    if (variantId) {
      await client.query('UPDATE product_variants SET stock = $1, updated_at = now() WHERE id = $2', [nextQty, variantId]);
      // Keep the product aggregate in sync with the sum of its variants.
      await client.query(
        `UPDATE products SET stock = (SELECT COALESCE(SUM(stock),0) FROM product_variants WHERE product_id = $1), updated_at = now() WHERE id = $1`,
        [productId]
      );
    } else {
      await client.query('UPDATE products SET stock = $1, updated_at = now() WHERE id = $2', [nextQty, productId]);
    }

    await client.query(
      `INSERT INTO stock_movements (product_id, variant_id, change_qty, prev_qty, new_qty, reason, type, reference, admin)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [productId, variantId || null, delta, prevQty, nextQty, String(reason || ''), String(type || 'manual'), reference || null, admin || null]
    );

    await client.query('COMMIT');
    return { ok: true, prevQty, newQty: nextQty, changeQty: delta };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// date range helpers
// ---------------------------------------------------------------------------

function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

function computeRange(range, fromStr, toStr) {
  const now = new Date();
  const today = startOfDay(now);
  const DAY = 86400000;
  let start = null;
  let end = null;
  let prevStart = null;
  let prevEnd = null;

  switch (range) {
    case 'today':
      start = today; end = now;
      prevStart = new Date(today.getTime() - DAY); prevEnd = today;
      break;
    case 'yesterday':
      start = new Date(today.getTime() - DAY); end = today;
      prevStart = new Date(today.getTime() - 2 * DAY); prevEnd = start;
      break;
    case '7d':
      start = new Date(today.getTime() - 6 * DAY); end = now;
      prevStart = new Date(today.getTime() - 13 * DAY); prevEnd = start;
      break;
    case '30d':
      start = new Date(today.getTime() - 29 * DAY); end = now;
      prevStart = new Date(today.getTime() - 59 * DAY); prevEnd = start;
      break;
    case 'this_month':
      start = new Date(now.getFullYear(), now.getMonth(), 1); end = now;
      prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1); prevEnd = start;
      break;
    case 'last_month':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      end = new Date(now.getFullYear(), now.getMonth(), 1);
      prevStart = new Date(now.getFullYear(), now.getMonth() - 2, 1); prevEnd = start;
      break;
    case 'all':
      break;
    case 'custom':
      if (fromStr) start = new Date(fromStr + 'T00:00:00');
      if (toStr) end = new Date(toStr + 'T23:59:59.999');
      break;
    default:
      start = today; end = now;
  }
  return { start, end, prevStart, prevEnd };
}

function buildWhere(start, end, params) {
  const clauses = [];
  if (start) { params.push(start.toISOString()); clauses.push(`created_at >= $${params.length}`); }
  if (end) { params.push(end.toISOString()); clauses.push(`created_at <= $${params.length}`); }
  return clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
}

const COLLECTED_STATUSES = ['Completed', 'Paid', 'Captured', 'paid', 'captured', 'completed'];

async function financialsFor(pool, start, end) {
  const params = [];
  const where = buildWhere(start, end, params);
  const { rows } = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE status <> 'Cancelled')                                   AS order_count,
       COUNT(*) FILTER (WHERE status = 'Cancelled')                                    AS cancelled_count,
       COALESCE(SUM(amount) FILTER (WHERE status <> 'Cancelled'), 0)                   AS gross_sales,
       COALESCE(SUM(amount) FILTER (WHERE status <> 'Cancelled'
                 AND payment_status = ANY($${params.length + 1}::text[])), 0)       AS collected,
       COALESCE(SUM(refund_amount) FILTER (WHERE status <> 'Cancelled'), 0)            AS refunds,
       COUNT(*) FILTER (WHERE status <> 'Cancelled'
                 AND NOT (payment_status = ANY($${params.length + 1}::text[])))      AS pending_payments
     FROM orders ${where}`,
    [...params, COLLECTED_STATUSES]
  );
  const r = rows[0] || {};
  const orderCount = Number(r.order_count || 0);
  const gross = Number(r.gross_sales || 0);
  const collected = Number(r.collected || 0);
  const refunds = Number(r.refunds || 0);
  return {
    orderCount,
    cancelledCount: Number(r.cancelled_count || 0),
    grossSales: round2(gross),
    collected: round2(collected),
    refunds: round2(refunds),
    netRevenue: round2(collected - refunds),
    pendingPayments: Number(r.pending_payments || 0),
    avgOrderValue: orderCount ? round2(gross / orderCount) : 0
  };
}

function round2(n) { return Math.round(Number(n || 0) * 100) / 100; }
function pctDelta(current, previous) {
  const c = Number(current || 0);
  const p = Number(previous || 0);
  if (!p) return c ? 100 : 0;
  return Math.round(((c - p) / p) * 1000) / 10;
}

module.exports = {
  ORDER_STATUSES,
  normalizeStatus,
  statusRank,
  isTerminalStatus,
  canTransition,
  recordStatusChange,
  adjustStock,
  handleAdminApi
};

// ---------------------------------------------------------------------------
// route dispatcher
// ---------------------------------------------------------------------------

/**
 * @param {object} ctx
 * @param {import('http').IncomingMessage} ctx.req
 * @param {import('http').ServerResponse} ctx.res
 * @param {string} ctx.pathname  URL pathname (no query)
 * @param {string} ctx.method    HTTP method
 * @param {URL}    ctx.requestUrl parsed URL (for query params)
 * @param {object} ctx.deps      { pool, sendJson, readBody, requireAdmin, getAdminName }
 * @returns {Promise<boolean>}   true when the request was handled
 */
async function handleAdminApi(ctx) {
  const { res, pathname, method, requestUrl, deps } = ctx;
  const { pool, sendJson, readBody, requireAdmin, getAdminName } = deps;

  const isAdmin = () => requireAdmin(ctx.req, res);
  const adminName = () => (typeof getAdminName === 'function' ? getAdminName(ctx.req) : null);

  // ---------------- dashboard ----------------
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    if (!isAdmin()) return true;
    const range = requestUrl.searchParams.get('range') || 'today';
    const from = requestUrl.searchParams.get('from');
    const to = requestUrl.searchParams.get('to');
    const { start, end, prevStart, prevEnd } = computeRange(range, from, to);
    const [current, previous] = await Promise.all([
      financialsFor(pool, start, end),
      (prevStart ? financialsFor(pool, prevStart, prevEnd) : Promise.resolve(null))
    ]);

    const lifeRes = await pool.query(
      `SELECT COUNT(*) FILTER (WHERE status <> 'Cancelled') AS c,
              COALESCE(SUM(amount) FILTER (WHERE status <> 'Cancelled'),0) AS s
       FROM orders`
    );
    const lifetime = {
      orderCount: Number(lifeRes.rows[0].c || 0),
      grossSales: round2(lifeRes.rows[0].s || 0)
    };

    const invRes = await pool.query(
      `WITH lines AS (
         SELECT v.stock AS stock, v.cost AS cost, p.min_stock AS min_stock
           FROM products p
           JOIN product_variants v ON v.product_id = p.id AND v.active IS NOT FALSE
          WHERE p.active IS NOT FALSE
         UNION ALL
         SELECT p.stock, p.cost, p.min_stock
           FROM products p
          WHERE p.active IS NOT FALSE
            AND NOT EXISTS (
              SELECT 1 FROM product_variants v
               WHERE v.product_id = p.id AND v.active IS NOT FALSE
            )
       )
       SELECT (SELECT COUNT(*) FROM products WHERE active IS NOT FALSE) AS total_products,
              COUNT(*)                                                    AS total_variants,
              COALESCE(SUM(stock),0)                                      AS total_stock,
              COUNT(*) FILTER (WHERE stock <= 0)                         AS out_of_stock,
              COUNT(*) FILTER (WHERE stock > 0 AND stock <= min_stock)   AS low_stock,
              COALESCE(SUM(stock * cost),0)                               AS inventory_value
         FROM lines`
    );
    const inv = invRes.rows[0];

    const dispatchRes = await pool.query(
      `SELECT COUNT(*) AS n FROM orders
       WHERE ${start ? 'created_at >= $1 AND ' : ''}
             status NOT IN ('Cancelled','Delivered')`
      , start ? [start.toISOString()] : []
    );

    return sendJson(res, 200, {
      ok: true,
      range,
      current,
      previous,
      deltas: previous ? {
        orderCount: pctDelta(current.orderCount, previous.orderCount),
        grossSales: pctDelta(current.grossSales, previous.grossSales),
        netRevenue: pctDelta(current.netRevenue, previous.netRevenue),
        avgOrderValue: pctDelta(current.avgOrderValue, previous.avgOrderValue)
      } : null,
      lifetime,
      inventory: {
        totalProducts: Number(inv.total_products || 0),
        totalVariants: Number(inv.total_variants || 0),
        totalStock: Number(inv.total_stock || 0),
        outOfStock: Number(inv.out_of_stock || 0),
        lowStock: Number(inv.low_stock || 0),
        inventoryValue: round2(inv.inventory_value || 0)
      },
      pendingDispatch: Number(dispatchRes.rows[0].n || 0)
    });
  }

  if (pathname === '/api/dashboard/analytics' && method === 'GET') {
    if (!isAdmin()) return true;
    const range = requestUrl.searchParams.get('range') || '30d';
    const from = requestUrl.searchParams.get('from');
    const to = requestUrl.searchParams.get('to');
    const { start, end } = computeRange(range, from, to);

    const params = [];
    const where = buildWhere(start, end, params);

    // Daily revenue/orders series (bucket by day). Only include non-cancelled.
    const seriesRes = await pool.query(
      `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS bucket,
              COALESCE(SUM(amount),0) AS revenue,
              COUNT(*) AS orders
       FROM orders ${where ? where + ' AND' : 'WHERE'} status <> 'Cancelled'
       GROUP BY 1 ORDER BY 1`,
      params
    );

    const monthlyRes = await pool.query(
      `SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS bucket,
              COALESCE(SUM(amount),0) AS revenue,
              COUNT(*) AS orders
       FROM orders WHERE status <> 'Cancelled'
       GROUP BY 1 ORDER BY 1 DESC LIMIT 12`
    );

    const payRes = await pool.query(
      `SELECT COALESCE(NULLIF(payment_method,''), NULLIF(payment_status,''), 'Unknown') AS method,
              COUNT(*) AS orders, COALESCE(SUM(amount),0) AS revenue
       FROM orders ${where ? where + ' AND' : 'WHERE'} status <> 'Cancelled'
       GROUP BY 1 ORDER BY revenue DESC`,
      params
    );

    const topProductsRes = await pool.query(
      `SELECT elem->>'name' AS name,
              SUM((elem->>'quantity')::numeric) AS qty,
              SUM((elem->>'quantity')::numeric * (elem->>'price')::numeric) AS revenue
       FROM orders o, jsonb_array_elements(o.item_details) elem
       ${where.replace('WHERE', 'WHERE o.') ? where.replace(/created_at/g, 'o.created_at') + ' AND' : 'WHERE'} o.status <> 'Cancelled'
       GROUP BY 1 ORDER BY revenue DESC LIMIT 10`,
      params
    );

    const categoryRes = await pool.query(
      `SELECT COALESCE(p.cat_label, p.cat, 'Uncategorised') AS category,
              SUM((elem->>'quantity')::numeric * (elem->>'price')::numeric) AS revenue,
              SUM((elem->>'quantity')::numeric) AS qty
       FROM orders o, jsonb_array_elements(o.item_details) elem
       JOIN products p ON p.id = elem->>'id'
       ${where.replace(/created_at/g, 'o.created_at') ? where.replace(/created_at/g, 'o.created_at') + ' AND' : 'WHERE'} o.status <> 'Cancelled'
       GROUP BY 1 ORDER BY revenue DESC LIMIT 8`,
      params
    );

    // New vs returning customers within the window.
    const nvrRes = await pool.query(
      `WITH in_range AS (
         SELECT DISTINCT customer_phone FROM orders
         WHERE customer_phone <> '' AND status <> 'Cancelled'
           ${start ? 'AND created_at >= $1' : ''} ${end ? `AND created_at <= $${start ? 2 : 1}` : ''}
       ),
       firsts AS (
         SELECT customer_phone, MIN(created_at) AS first_seen
         FROM orders WHERE customer_phone <> '' AND status <> 'Cancelled'
         GROUP BY customer_phone
       )
       SELECT
         COUNT(*) FILTER (WHERE f.first_seen >= ${start ? '$1' : 'now()'}) AS new_customers,
         COUNT(*) FILTER (WHERE f.first_seen <  ${start ? '$1' : 'now()'}) AS returning_customers
       FROM in_range ir JOIN firsts f ON f.customer_phone = ir.customer_phone`,
      start ? (end ? [start.toISOString(), end.toISOString()] : [start.toISOString()]) : []
    );

    return sendJson(res, 200, {
      ok: true,
      range,
      series: seriesRes.rows.map(r => ({ date: r.bucket, revenue: round2(r.revenue), orders: Number(r.orders) })),
      monthly: monthlyRes.rows.map(r => ({ month: r.bucket, revenue: round2(r.revenue), orders: Number(r.orders) })).reverse(),
      paymentMix: payRes.rows.map(r => ({ method: r.method, orders: Number(r.orders), revenue: round2(r.revenue) })),
      topProducts: topProductsRes.rows.map(r => ({ name: r.name, qty: Number(r.qty || 0), revenue: round2(r.revenue) })),
      categoryRevenue: categoryRes.rows.map(r => ({ category: r.category, revenue: round2(r.revenue), qty: Number(r.qty || 0) })),
      customers: {
        new: Number((nvrRes.rows[0] || {}).new_customers || 0),
        returning: Number((nvrRes.rows[0] || {}).returning_customers || 0)
      }
    });
  }

  if (pathname === '/api/dashboard/insights' && method === 'GET') {
    if (!isAdmin()) return true;
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

    const [bestProduct, topCategory, topCustomer, topLocality] = await Promise.all([
      pool.query(
        `SELECT elem->>'name' AS name, SUM((elem->>'quantity')::numeric) AS qty
         FROM orders o, jsonb_array_elements(o.item_details) elem
         WHERE o.status <> 'Cancelled' AND o.created_at >= $1
         GROUP BY 1 ORDER BY qty DESC LIMIT 1`, [monthStart]),
      pool.query(
        `SELECT COALESCE(p.cat_label, p.cat, 'Uncategorised') AS category,
                SUM((elem->>'quantity')::numeric * (elem->>'price')::numeric) AS revenue
         FROM orders o, jsonb_array_elements(o.item_details) elem
         JOIN products p ON p.id = elem->>'id'
         WHERE o.status <> 'Cancelled' AND o.created_at >= $1
         GROUP BY 1 ORDER BY revenue DESC LIMIT 1`, [monthStart]),
      pool.query(
        `SELECT customer, customer_phone, COUNT(*) AS orders, COALESCE(SUM(amount),0) AS spend
         FROM orders WHERE status <> 'Cancelled' AND customer_phone <> ''
         GROUP BY customer, customer_phone ORDER BY orders DESC, spend DESC LIMIT 1`),
      pool.query(
        `SELECT locality, COUNT(*) AS orders
         FROM orders WHERE status <> 'Cancelled' AND locality <> ''
         GROUP BY locality ORDER BY orders DESC LIMIT 1`)
    ]);

    return sendJson(res, 200, {
      ok: true,
      bestSellingProduct: bestProduct.rows[0] ? { name: bestProduct.rows[0].name, qty: Number(bestProduct.rows[0].qty || 0) } : null,
      topCategory: topCategory.rows[0] ? { category: topCategory.rows[0].category, revenue: round2(topCategory.rows[0].revenue) } : null,
      topCustomer: topCustomer.rows[0] ? { name: topCustomer.rows[0].customer, phone: topCustomer.rows[0].customer_phone, orders: Number(topCustomer.rows[0].orders), spend: round2(topCustomer.rows[0].spend) } : null,
      topLocality: topLocality.rows[0] ? { locality: topLocality.rows[0].locality, orders: Number(topLocality.rows[0].orders) } : null
    });
  }

  // ---------------- product variants ----------------
  if (pathname === '/api/variants' && method === 'GET') {
    if (!isAdmin()) return true;
    const productId = requestUrl.searchParams.get('productId');
    const { rows } = productId
      ? await pool.query('SELECT * FROM product_variants WHERE product_id = $1 ORDER BY price ASC', [productId])
      : await pool.query('SELECT * FROM product_variants ORDER BY product_id, price ASC');
    return sendJson(res, 200, { ok: true, variants: rows.map(rowToVariant) });
  }

  if (pathname === '/api/variants' && method === 'POST') {
    if (!isAdmin()) return true;
    const body = await readBody(ctx.req);
    const productId = String(body.productId || '').trim();
    if (!productId) return sendJson(res, 400, { error: 'productId is required' });
    const prod = await pool.query('SELECT id FROM products WHERE id = $1', [productId]);
    if (!prod.rows[0]) return sendJson(res, 404, { error: 'Product not found' });

    const sku = String(body.sku || `${productId}-${Date.now().toString().slice(-4)}`).trim();
    try {
      const { rows } = await pool.query(
        `INSERT INTO product_variants (product_id, sku, pack_size, price, mrp, stock, cost, weight, active, is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [productId, sku, String(body.packSize || ''), num(body.price), num(body.mrp), int(body.stock), num(body.cost), body.weight ?? null, body.active !== false, body.isDefault === true]
      );
      await syncProductAggregate(pool, productId);
      return sendJson(res, 200, { ok: true, variant: rowToVariant(rows[0]) });
    } catch (err) {
      if (err.code === '23505') return sendJson(res, 409, { error: 'A variant with this SKU already exists.' });
      throw err;
    }
  }

  if (pathname.startsWith('/api/variants/') && method === 'PUT') {
    if (!isAdmin()) return true;
    const id = Number(pathname.split('/').pop());
    if (!Number.isFinite(id)) return sendJson(res, 400, { error: 'Invalid variant id' });
    const body = await readBody(ctx.req);
    try {
      const { rows } = await pool.query(
        `UPDATE product_variants SET
           sku = COALESCE($2, sku), pack_size = COALESCE($3, pack_size),
           price = COALESCE($4, price), mrp = COALESCE($5, mrp),
           stock = COALESCE($6, stock), cost = COALESCE($7, cost),
           weight = $8, active = COALESCE($9, active),
           updated_at = now()
         WHERE id = $1 RETURNING *`,
        [id, body.sku != null ? String(body.sku) : null, body.packSize != null ? String(body.packSize) : null,
         body.price != null ? num(body.price) : null, body.mrp != null ? num(body.mrp) : null,
         body.stock != null ? int(body.stock) : null, body.cost != null ? num(body.cost) : null,
         body.weight ?? null,
         body.active != null ? body.active !== false : null]
      );
      if (!rows[0]) return sendJson(res, 404, { error: 'Variant not found' });
      await syncProductAggregate(pool, rows[0].product_id);
      return sendJson(res, 200, { ok: true, variant: rowToVariant(rows[0]) });
    } catch (err) {
      if (err.code === '23505') return sendJson(res, 409, { error: 'A variant with this SKU already exists.' });
      throw err;
    }
  }

  if (pathname.startsWith('/api/variants/') && method === 'DELETE') {
    if (!isAdmin()) return true;
    const id = Number(pathname.split('/').pop());
    const { rows } = await pool.query('DELETE FROM product_variants WHERE id = $1 RETURNING product_id', [id]);
    if (rows[0]) await syncProductAggregate(pool, rows[0].product_id);
    return sendJson(res, 200, { ok: true });
  }

  // ---------------- inventory ----------------
  if (pathname === '/api/inventory/overview' && method === 'GET') {
    if (!isAdmin()) return true;
    const status = requestUrl.searchParams.get('status') || 'all';
    const search = (requestUrl.searchParams.get('search') || requestUrl.searchParams.get('q') || '').trim().toLowerCase();

    // One inventory line per pack size so each variety carries its own cost,
    // stock and status. Products without variants fall back to a single
    // product-level line, so nothing disappears from the report.
    const { rows } = await pool.query(
      `SELECT p.id AS product_id, p.name, p.cat, p.cat_label,
              v.id AS variant_id, v.pack_size, v.stock, v.cost, p.min_stock
         FROM products p
         JOIN product_variants v ON v.product_id = p.id AND v.active IS NOT FALSE
        WHERE p.active IS NOT FALSE
       UNION ALL
       SELECT p.id, p.name, p.cat, p.cat_label, NULL, p.pack_size, p.stock, p.cost, p.min_stock
         FROM products p
        WHERE p.active IS NOT FALSE
          AND NOT EXISTS (
            SELECT 1 FROM product_variants v
             WHERE v.product_id = p.id AND v.active IS NOT FALSE
          )`
    );

    const lines = rows.map(r => {
      const stock = Number(r.stock || 0);
      const minStock = Number(r.min_stock || 0);
      const cost = Number(r.cost || 0);
      return {
        id: r.product_id,
        variantId: r.variant_id == null ? null : Number(r.variant_id),
        packSize: r.pack_size || '',
        name: r.name,
        cat: r.cat,
        catLabel: r.cat_label,
        cost,
        stock,
        minStock,
        value: round2(stock * cost),
        status: stock <= 0 ? 'out' : (stock <= minStock ? 'low' : 'ok')
      };
    });

    // Totals always reflect the full catalogue; filters only narrow the list.
    const totals = {
      totalProducts: new Set(lines.map(l => l.id)).size,
      totalVariants: lines.length,
      totalStock: lines.reduce((sum, l) => sum + l.stock, 0),
      inventoryValue: round2(lines.reduce((sum, l) => sum + l.value, 0)),
      outOfStock: lines.filter(l => l.status === 'out').length,
      lowStock: lines.filter(l => l.status === 'low').length
    };

    let items = lines;
    if (search) {
      items = items.filter(l => (l.name + ' ' + l.id + ' ' + (l.cat || '') + ' ' + l.packSize).toLowerCase().includes(search));
    }
    if (status !== 'all') items = items.filter(l => l.status === status);
    items = items.slice().sort((a, b) => (a.stock - b.stock) || String(a.name).localeCompare(String(b.name)));

    return sendJson(res, 200, { ok: true, totals, items });
  }

  if (pathname === '/api/inventory/adjust' && method === 'POST') {
    if (!isAdmin()) return true;
    const body = await readBody(ctx.req);
    const result = await adjustStock(String(body.productId || ''), {
      variantId: body.variantId || null,
      mode: body.mode || 'increase',
      quantity: body.quantity,
      reason: body.reason || '',
      type: 'manual',
      admin: adminName()
    });
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (pathname === '/api/stock-movements' && method === 'GET') {
    if (!isAdmin()) return true;
    const productId = requestUrl.searchParams.get('productId');
    const type = requestUrl.searchParams.get('type');
    const limit = Math.min(Number(requestUrl.searchParams.get('limit') || 100), 500);
    const params = [];
    const clauses = [];
    if (productId) { params.push(productId); clauses.push(`sm.product_id = $${params.length}`); }
    if (type) { params.push(type); clauses.push(`sm.type = $${params.length}`); }
    const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
    params.push(limit);
    const { rows } = await pool.query(
      `SELECT sm.*, p.name AS product_name, p.cat_label
       FROM stock_movements sm LEFT JOIN products p ON p.id = sm.product_id
       ${where} ORDER BY sm.created_at DESC LIMIT $${params.length}`, params
    );
    return sendJson(res, 200, {
      ok: true,
      movements: rows.map(r => ({
        id: r.id, productId: r.product_id, productName: r.product_name, category: r.cat_label,
        variantId: r.variant_id, changeQty: r.change_qty, prevQty: r.prev_qty, newQty: r.new_qty,
        reason: r.reason, type: r.type, reference: r.reference, admin: r.admin, createdAt: r.created_at
      }))
    });
  }

  // ---------------- single order detail (admin) ----------------
  if (pathname.startsWith('/api/orders/') && method === 'GET' && !pathname.endsWith('/track')) {
    if (!isAdmin()) return true;
    const id = decodeURIComponent(pathname.slice('/api/orders/'.length));
    if (!id || id === 'track') return false;
    const orderRes = await pool.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (!orderRes.rows[0]) return sendJson(res, 404, { error: 'Order not found' });
    const historyRes = await pool.query(
      'SELECT old_status, new_status, changed_by, note, created_at FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC',
      [id]
    );
    return sendJson(res, 200, {
      ok: true,
      order: rowToAdminOrder(orderRes.rows[0]),
      history: historyRes.rows.map(h => ({
        oldStatus: h.old_status, newStatus: h.new_status, changedBy: h.changed_by, note: h.note, createdAt: h.created_at
      }))
    });
  }

  // ---------------- internal notes ----------------
  if (pathname.startsWith('/api/orders/') && pathname.endsWith('/notes') && method === 'POST') {
    if (!isAdmin()) return true;
    const id = decodeURIComponent(pathname.slice('/api/orders/'.length, -'/notes'.length));
    const body = await readBody(ctx.req);
    const note = String(body.note || '').trim();
    if (!note) return sendJson(res, 400, { error: 'note is required' });
    const stamp = `[${new Date().toISOString()}] ${adminName() || 'admin'}: ${note}`;
    const { rows } = await pool.query(
      `UPDATE orders SET internal_notes = CASE WHEN internal_notes = '' THEN $2 ELSE internal_notes || E'\\n' || $2 END
       WHERE id = $1 RETURNING internal_notes`,
      [id, stamp]
    );
    if (!rows[0]) return sendJson(res, 404, { error: 'Order not found' });
    return sendJson(res, 200, { ok: true, internalNotes: rows[0].internal_notes });
  }

  // ---------------- delete order (admin) ----------------
  if (pathname.startsWith('/api/orders/') && method === 'DELETE') {
    if (!isAdmin()) return true;
    const id = decodeURIComponent(pathname.slice('/api/orders/'.length));
    if (!id) return sendJson(res, 400, { error: 'Order id is required' });
    // order_status_history and refunds reference orders with ON DELETE CASCADE,
    // so removing the order row clears its linked rows automatically.
    const del = await pool.query('DELETE FROM orders WHERE id = $1 RETURNING id', [id]);
    if (!del.rows[0]) return sendJson(res, 404, { error: 'Order not found' });
    return sendJson(res, 200, { ok: true, deleted: id });
  }

  // =========================================================================
  // Phase 2 — Customer CRM & segmentation
  // =========================================================================

  if (pathname === '/api/crm/customers' && method === 'GET') {
    if (!isAdmin()) return true;
    const q = (requestUrl.searchParams.get('q') || '').trim();
    const segment = (requestUrl.searchParams.get('segment') || 'all').trim();
    const statusFilter = (requestUrl.searchParams.get('status') || '').trim();
    const sort = (requestUrl.searchParams.get('sort') || 'spend').trim();
    const dir = (requestUrl.searchParams.get('dir') || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(1, int(requestUrl.searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(5, int(requestUrl.searchParams.get('pageSize') || 20)));

    const params = [];
    const clauses = [];
    if (q) {
      params.push('%' + q.toLowerCase() + '%');
      clauses.push(`(lower(name) LIKE $${params.length} OR lower(phone) LIKE $${params.length} OR lower(email) LIKE $${params.length} OR lower(loc) LIKE $${params.length} OR lower(since) LIKE $${params.length})`);
    }
    if (statusFilter === 'active' || statusFilter === 'blocked') {
      params.push(statusFilter); clauses.push(`status = $${params.length}`);
    }
    const seg = segmentClause(segment);
    if (seg) clauses.push(seg);
    const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
    const sortCol = ({ name: 'name', orders: 'orders', spend: 'spend', since: 'created_at', last: 'last_order_at', status: 'status' })[sort] || 'spend';

    const countRes = await pool.query(`SELECT COUNT(*)::int AS c FROM (${CUSTOMER_BASE_SQL}) t ${where}`, params);
    const listRes = await pool.query(
      `SELECT * FROM (${CUSTOMER_BASE_SQL}) t ${where}
       ORDER BY ${sortCol} ${dir} NULLS LAST, id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize]
    );

    return sendJson(res, 200, {
      ok: true,
      total: Number(countRes.rows[0].c || 0),
      page, pageSize, segment, dir,
      segments: await crmSegmentsWithCounts(pool),
      customers: listRes.rows.map(rowToCrmCustomer)
    });
  }

  if (pathname === '/api/crm/segments' && method === 'GET') {
    if (!isAdmin()) return true;
    return sendJson(res, 200, { ok: true, segments: await crmSegmentsWithCounts(pool) });
  }

  if (pathname.startsWith('/api/crm/customers/') && method === 'GET') {
    if (!isAdmin()) return true;
    const id = int(decodeURIComponent(pathname.slice('/api/crm/customers/'.length)));
    if (!Number.isFinite(id)) return sendJson(res, 400, { error: 'Invalid customer id' });
    const { rows } = await pool.query(`SELECT * FROM (${CUSTOMER_BASE_SQL}) t WHERE id = $1`, [id]);
    if (!rows[0]) return sendJson(res, 404, { error: 'Customer not found' });
    const c = rows[0];
    const phone = c.phone || '';
    const name = c.name || '';

    const ordersRes = await pool.query(
      `SELECT * FROM orders
       WHERE (customer_phone <> '' AND customer_phone = $1) OR lower(customer) = lower($2)
       ORDER BY created_at DESC`,
      [phone, name]
    );
    const orders = ordersRes.rows.map(rowToAdminOrder);

    const addressSeen = new Set();
    const addresses = [];
    for (const o of ordersRes.rows) {
      const label = o.locality || '';
      const address = o.address || '';
      const key = label + '|' + address;
      if (!address && !label) continue;
      if (addressSeen.has(key)) continue;
      addressSeen.add(key);
      addresses.push({ label: label || 'Address', address, locality: label });
    }

    const prodRes = await pool.query(
      `SELECT elem->>'name' AS name,
              SUM((elem->>'quantity')::numeric) AS qty,
              SUM((elem->>'quantity')::numeric * (elem->>'price')::numeric) AS revenue
       FROM orders o, jsonb_array_elements(o.item_details) elem
       WHERE (o.customer_phone <> '' AND o.customer_phone = $1) OR lower(o.customer) = lower($2)
       GROUP BY 1 ORDER BY revenue DESC LIMIT 10`,
      [phone, name]
    );

    const refundRes = await pool.query(
      `SELECT r.*, o.customer FROM refunds r JOIN orders o ON o.id = r.order_id
       WHERE (o.customer_phone <> '' AND o.customer_phone = $1) OR lower(o.customer) = lower($2)
       ORDER BY r.created_at DESC`,
      [phone, name]
    );

    const refunds = refundRes.rows.map(rowToRefund);
    return sendJson(res, 200, {
      ok: true,
      customer: rowToCrmCustomer(c),
      orders,
      addresses,
      topProducts: prodRes.rows.map(r => ({ name: r.name, qty: Number(r.qty || 0), revenue: round2(r.revenue) })),
      refunds,
      activity: {
        recentOrders: orders.slice(0, 5),
        cancelledOrders: orders.filter(o => o.status === 'Cancelled').length,
        refundedAmount: round2(refunds.filter(r => r.status === 'processed' || r.status === 'manual').reduce((s, r) => s + Number(r.amount || 0), 0))
      }
    });
  }

  if (pathname.startsWith('/api/crm/customers/') && (method === 'PATCH' || method === 'PUT')) {
    if (!isAdmin()) return true;
    const id = int(decodeURIComponent(pathname.slice('/api/crm/customers/'.length)));
    const body = await readBody(ctx.req);
    const fieldMap = { name: 'name', phone: 'phone', email: 'email', loc: 'loc', internalNotes: 'internal_notes' };
    const sets = [];
    const vals = [];
    for (const [key, col] of Object.entries(fieldMap)) {
      if (body[key] != null) { vals.push(String(body[key])); sets.push(`${col} = $${vals.length}`); }
    }
    if (body.status != null) {
      const st = String(body.status).toLowerCase();
      if (!['active', 'blocked'].includes(st)) return sendJson(res, 400, { error: 'status must be active or blocked' });
      vals.push(st); sets.push(`status = $${vals.length}`);
    }
    if (!sets.length) return sendJson(res, 400, { error: 'No editable fields provided' });
    vals.push(id);
    const { rows } = await pool.query(
      `UPDATE customers SET ${sets.join(', ')}, updated_at = now() WHERE id = $${vals.length} RETURNING *`,
      vals
    );
    if (!rows[0]) return sendJson(res, 404, { error: 'Customer not found' });
    return sendJson(res, 200, { ok: true, customer: rowToCrmCustomer({ ...rows[0], linked_orders: 0, cancelled_orders: 0 }) });
  }

  if (pathname.startsWith('/api/crm/customers/') && pathname.endsWith('/notes') && method === 'POST') {
    if (!isAdmin()) return true;
    const id = int(decodeURIComponent(pathname.slice('/api/crm/customers/'.length, -'/notes'.length)));
    const body = await readBody(ctx.req);
    const note = String(body.note || '').trim();
    if (!note) return sendJson(res, 400, { error: 'note is required' });
    const stamp = `[${new Date().toISOString()}] ${adminName() || 'admin'}: ${note}`;
    const { rows } = await pool.query(
      `UPDATE customers SET internal_notes = CASE WHEN internal_notes = '' THEN $2 ELSE internal_notes || E'\\n' || $2 END,
              updated_at = now()
       WHERE id = $1 RETURNING internal_notes`,
      [id, stamp]
    );
    if (!rows[0]) return sendJson(res, 404, { error: 'Customer not found' });
    return sendJson(res, 200, { ok: true, internalNotes: rows[0].internal_notes });
  }

  // =========================================================================
  // Phase 2 — Payments & Finance
  // =========================================================================

  if (pathname === '/api/finance/transactions' && method === 'GET') {
    if (!isAdmin()) return true;
    const q = (requestUrl.searchParams.get('q') || '').trim();
    const txnStatus = (requestUrl.searchParams.get('status') || 'all').trim();
    const channel = (requestUrl.searchParams.get('method') || 'all').trim();
    const range = requestUrl.searchParams.get('range') || 'all';
    const { start, end } = computeRange(range, requestUrl.searchParams.get('from'), requestUrl.searchParams.get('to'));
    const page = Math.max(1, int(requestUrl.searchParams.get('page') || 1));
    const pageSize = Math.min(200, Math.max(5, int(requestUrl.searchParams.get('pageSize') || 50)));

    const params = [];
    const clauses = [];
    if (start) { params.push(start.toISOString()); clauses.push(`o.created_at >= $${params.length}`); }
    if (end) { params.push(end.toISOString()); clauses.push(`o.created_at <= $${params.length}`); }
    if (q) {
      params.push('%' + q.toLowerCase() + '%');
      clauses.push(`(lower(o.id) LIKE $${params.length} OR lower(o.customer) LIKE $${params.length} OR lower(COALESCE(o.razorpay_payment_id,'')) LIKE $${params.length})`);
    }
    const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
    params.push(COLLECTED_STATUSES);
    const collectedIdx = params.length;

    const txCte = `
      WITH tx AS (
        SELECT o.id AS order_id, o.customer, o.customer_email, o.created_at, o.amount,
               o.payment_method, o.payment_status, o.razorpay_payment_id,
               CASE WHEN o.razorpay_payment_id IS NOT NULL OR o.payment_method ILIKE '%razorpay%'
                    THEN 'online' ELSE 'cod' END AS channel,
               CASE
                 WHEN o.payment_status = ANY($${collectedIdx}::text[]) THEN 'successful'
                 WHEN o.payment_status ILIKE 'fail%' THEN 'failed'
                 ELSE 'pending'
               END AS txn_status
        FROM orders o ${where}
      )`;

    const fClauses = [];
    if (txnStatus !== 'all') fClauses.push(`txn_status = '${txnStatus === 'successful' ? 'successful' : txnStatus === 'failed' ? 'failed' : 'pending'}'`);
    if (channel === 'cod' || channel === 'online') fClauses.push(`channel = '${channel}'`);
    const fWhere = fClauses.length ? 'WHERE ' + fClauses.join(' AND ') : '';

    const countRes = await pool.query(`${txCte} SELECT COUNT(*)::int AS c FROM tx ${fWhere}`, params);
    const listRes = await pool.query(
      `${txCte} SELECT * FROM tx ${fWhere} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      params
    );

    return sendJson(res, 200, {
      ok: true,
      total: Number(countRes.rows[0].c || 0),
      page, pageSize,
      transactions: listRes.rows.map(r => ({
        transactionId: r.razorpay_payment_id || r.order_id,
        orderId: r.order_id,
        customer: r.customer,
        customerEmail: r.customer_email || '',
        date: r.created_at,
        amount: round2(r.amount),
        method: r.payment_method || (r.channel === 'online' ? 'Razorpay' : 'COD'),
        provider: r.channel === 'online' ? 'Razorpay' : 'COD',
        channel: r.channel,
        paymentStatus: r.payment_status,
        status: r.txn_status,
        razorpayPaymentId: r.razorpay_payment_id || null
      }))
    });
  }

  if (pathname === '/api/finance/refunds' && method === 'GET') {
    if (!isAdmin()) return true;
    const statusFilter = (requestUrl.searchParams.get('status') || 'all').trim();
    const range = requestUrl.searchParams.get('range') || 'all';
    const { start, end } = computeRange(range, requestUrl.searchParams.get('from'), requestUrl.searchParams.get('to'));
    const params = [];
    const clauses = [];
    if (start) { params.push(start.toISOString()); clauses.push(`r.created_at >= $${params.length}`); }
    if (end) { params.push(end.toISOString()); clauses.push(`r.created_at <= $${params.length}`); }
    if (['pending', 'processed', 'failed', 'manual'].includes(statusFilter)) {
      params.push(statusFilter); clauses.push(`r.status = $${params.length}`);
    }
    const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
    const { rows } = await pool.query(
      `SELECT r.*, o.customer, o.amount AS order_amount FROM refunds r
       JOIN orders o ON o.id = r.order_id ${where}
       ORDER BY r.created_at DESC LIMIT 500`,
      params
    );
    const totalsRes = await pool.query(
      `SELECT COALESCE(SUM(amount) FILTER (WHERE status IN ('processed','manual')),0) AS refunded,
              COALESCE(SUM(amount) FILTER (WHERE status = 'pending'),0) AS pending,
              COUNT(*)::int AS total FROM refunds ${where}`,
      params
    );
    const t = totalsRes.rows[0];
    return sendJson(res, 200, {
      ok: true,
      totals: { refunded: round2(t.refunded), pending: round2(t.pending), count: Number(t.total || 0) },
      refunds: rows.map(r => ({ ...rowToRefund(r), customer: r.customer, orderAmount: round2(r.order_amount) }))
    });
  }

  if (pathname === '/api/finance/refunds' && method === 'POST') {
    if (!isAdmin()) return true;
    const body = await readBody(ctx.req);
    const orderId = String(body.orderId || '').trim();
    if (!orderId) return sendJson(res, 400, { error: 'orderId is required' });

    const orderRes = await pool.query('SELECT * FROM orders WHERE id = $1', [orderId]);
    const order = orderRes.rows[0];
    if (!order) return sendJson(res, 404, { error: 'Order not found' });

    const orderAmount = Number(order.amount || 0);
    const paidRes = await pool.query(
      `SELECT COALESCE(SUM(amount),0) AS s FROM refunds WHERE order_id = $1 AND status IN ('processed','manual')`,
      [orderId]
    );
    const already = Number(paidRes.rows[0].s || 0);
    const available = round2(Math.max(orderAmount - already, 0));
    if (available <= 0) return sendJson(res, 409, { error: 'This order has already been fully refunded.' });

    const type = body.type === 'partial' ? 'partial' : 'full';
    const amount = type === 'full' ? available : round2(Number(body.amount || 0));
    if (!(amount > 0)) return sendJson(res, 400, { error: 'Refund amount must be greater than zero.' });
    if (amount > available + 0.001) {
      return sendJson(res, 400, { error: `Refund exceeds the refundable balance (₹${available}).` });
    }

    const reason = String(body.reason || '').trim();
    const admin = adminName();
    const isOnline = !!order.razorpay_payment_id;
    let status = 'pending';
    let razorpayRefundId = null;
    let notes = String(body.notes || '').trim();

    if (isOnline) {
      let refund;
      try {
        const razorpay = require('./razorpay');
        refund = await razorpay.payments.refund(order.razorpay_payment_id, {
          amount: Math.round(amount * 100),
          notes: reason || `Refund for order ${orderId}`
        });
      } catch (err) {
        const detail = (err && err.error && err.error.description) || err.message || 'Refund failed';
        await pool.query(
          `INSERT INTO refunds (order_id, razorpay_payment_id, amount, type, reason, status, admin, notes)
           VALUES ($1,$2,$3,$4,$5,'failed',$6,$7)`,
          [orderId, order.razorpay_payment_id, amount, type, reason, admin, detail]
        );
        return sendJson(res, 502, { error: 'Razorpay refund failed: ' + detail });
      }
      razorpayRefundId = refund.id;
      status = refund.status === 'processed' ? 'processed' : (refund.status === 'failed' ? 'failed' : 'pending');
    } else {
      status = 'manual';
      notes = (notes ? notes + ' · ' : '') + 'Manual COD refund — settle offline';
    }

    const ins = await pool.query(
      `INSERT INTO refunds (order_id, razorpay_payment_id, razorpay_refund_id, amount, type, reason, status, admin, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [orderId, isOnline ? order.razorpay_payment_id : null, razorpayRefundId, amount, type, reason, status, admin, notes]
    );

    await pool.query(
      `UPDATE orders SET refund_amount =
         (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE order_id = $1 AND status IN ('processed','manual'))
       WHERE id = $1`,
      [orderId]
    );

    return sendJson(res, 200, { ok: true, refund: rowToRefund(ins.rows[0]) });
  }

  if (pathname === '/api/finance/summary' && method === 'GET') {
    if (!isAdmin()) return true;
    const range = requestUrl.searchParams.get('range') || 'all';
    const { start, end } = computeRange(range, requestUrl.searchParams.get('from'), requestUrl.searchParams.get('to'));

    const fin = await financialsFor(pool, start, end);
    const params = [];
    const where = buildWhere(start, end, params);
    const scope = where ? where + " AND status <> 'Cancelled'" : "WHERE status <> 'Cancelled'";
    params.push(COLLECTED_STATUSES);

    const chRes = await pool.query(
      `SELECT
         COALESCE(SUM(amount) FILTER (WHERE payment_status = ANY($${params.length}::text[])
           AND (razorpay_payment_id IS NOT NULL OR payment_method ILIKE '%razorpay%')), 0) AS online_collected,
         COALESCE(SUM(amount) FILTER (WHERE payment_status = ANY($${params.length}::text[])
           AND NOT (razorpay_payment_id IS NOT NULL OR payment_method ILIKE '%razorpay%')), 0) AS cod_collected,
         COUNT(*) FILTER (WHERE payment_status ILIKE 'fail%') AS failed_count
       FROM orders ${scope}`,
      params
    );
    const ch = chRes.rows[0];

    const refParams = [];
    const refWhere = buildWhere(start, end, refParams);
    const refRes = await pool.query(
      `SELECT COALESCE(SUM(amount) FILTER (WHERE status IN ('processed','manual')),0) AS refunded,
              COUNT(*)::int AS refund_count
       FROM refunds ${refWhere}`,
      refParams
    );

    return sendJson(res, 200, {
      ok: true,
      range,
      metrics: {
        orderCount: fin.orderCount,
        cancelledCount: fin.cancelledCount,
        grossSales: fin.grossSales,
        collected: fin.collected,
        refunds: round2(refRes.rows[0].refunded),
        netCollected: round2(fin.collected - Number(refRes.rows[0].refunded || 0)),
        pendingPayments: fin.pendingPayments,
        avgOrderValue: fin.avgOrderValue,
        codCollected: round2(ch.cod_collected),
        onlineCollected: round2(ch.online_collected),
        failedTransactions: Number(ch.failed_count || 0),
        refundCount: Number(refRes.rows[0].refund_count || 0)
      },
      // Discounts / delivery charges / GST are not stored in the current orders
      // schema, so they are reported as untracked rather than fabricated.
      notTracked: ['discounts', 'deliveryCharges', 'taxes']
    });
  }

  // ---------------- events (admin management) ----------------
  // Poster image upload. The browser sends the raw image bytes (not multipart),
  // so no extra parser is needed; the file is written to the static images
  // folder and returned as a URL the storefront can render directly.
  if (pathname === '/api/admin/events/upload' && method === 'POST') {
    if (!isAdmin()) return true;
    const raw = await readRawBody(ctx.req, MAX_POSTER_BYTES);
    if (!raw || !raw.length) return sendJson(res, 400, { error: 'No image data received.' });
    const ext = posterExt(ctx.req.headers['content-type']);
    if (!ext) return sendJson(res, 400, { error: 'Unsupported image type. Use JPG, PNG, WEBP or GIF.' });
    const filename = 'event-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + ext;
    await fs.mkdir(EVENT_POSTER_DIR, { recursive: true });
    await fs.writeFile(path.join(EVENT_POSTER_DIR, filename), raw);
    return sendJson(res, 200, { ok: true, url: '/images/events/' + filename });
  }

  // Product image upload. Same raw-bytes pattern as event posters: the browser
  // POSTs the image with its own content-type, the bytes are written to the
  // static products image folder, and a URL the storefront can render is returned.
  if (pathname === '/api/admin/products/upload' && method === 'POST') {
    if (!isAdmin()) return true;
    const raw = await readRawBody(ctx.req, MAX_POSTER_BYTES);
    if (!raw || !raw.length) return sendJson(res, 400, { error: 'No image data received.' });
    const ext = posterExt(ctx.req.headers['content-type']);
    if (!ext) return sendJson(res, 400, { error: 'Unsupported image type. Use JPG, PNG, WEBP or GIF.' });
    const filename = 'product-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + ext;
    await fs.mkdir(PRODUCT_IMAGE_DIR, { recursive: true });
    await fs.writeFile(path.join(PRODUCT_IMAGE_DIR, filename), raw);
    return sendJson(res, 200, { ok: true, url: '/images/products/' + filename });
  }

  if (pathname === '/api/admin/events' && method === 'GET') {
    if (!isAdmin()) return true;
    const events = await fetchEvents(pool, { publishedOnly: false });
    return sendJson(res, 200, { ok: true, events });
  }

  if (pathname === '/api/admin/events' && method === 'POST') {
    if (!isAdmin()) return true;
    await ensureAdminSchema();
    const body = await readBody(ctx.req);
    const clean = validateEventPayload(body);
    if (clean.error) return sendJson(res, 400, { error: clean.error });
    const ins = await pool.query(
      `INSERT INTO events (title, category, event_date, start_time, end_time, venue, description, event_link, published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [clean.title, clean.category, clean.date, clean.startTime, clean.endTime, clean.venue, clean.description, clean.link, clean.published]
    );
    await savePosters(pool, ins.rows[0].id, clean.posters);
    return sendJson(res, 201, { ok: true, id: ins.rows[0].id, events: await fetchEvents(pool, { publishedOnly: false }) });
  }

  if (pathname.startsWith('/api/admin/events/') && pathname.endsWith('/registrations') && method === 'GET') {
    if (!isAdmin()) return true;
    await ensureAdminSchema();
    const id = Number(pathname.slice('/api/admin/events/'.length, -'/registrations'.length));
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid event.' });
    const { rows } = await pool.query(
      `SELECT id, name, email, phone, gender, created_at
         FROM event_registrations WHERE event_id = $1 ORDER BY created_at DESC`,
      [id]
    );
    return sendJson(res, 200, {
      ok: true,
      registrations: rows.map((r) => ({
        id: r.id,
        name: r.name || '',
        email: r.email || '',
        phone: r.phone || '',
        gender: r.gender || '',
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      }))
    });
  }

  if (pathname.startsWith('/api/admin/events/') && method === 'PUT') {
    if (!isAdmin()) return true;
    await ensureAdminSchema();
    const id = Number(pathname.slice('/api/admin/events/'.length));
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid event.' });
    const body = await readBody(ctx.req);
    const clean = validateEventPayload(body);
    if (clean.error) return sendJson(res, 400, { error: clean.error });
    const upd = await pool.query(
      `UPDATE events SET title=$1, category=$2, event_date=$3, start_time=$4, end_time=$5,
              venue=$6, description=$7, event_link=$8, published=$9, updated_at = now()
        WHERE id = $10 RETURNING id`,
      [clean.title, clean.category, clean.date, clean.startTime, clean.endTime, clean.venue, clean.description, clean.link, clean.published, id]
    );
    if (!upd.rows[0]) return sendJson(res, 404, { error: 'Event not found.' });
    await savePosters(pool, id, clean.posters);
    return sendJson(res, 200, { ok: true, id, events: await fetchEvents(pool, { publishedOnly: false }) });
  }

  if (pathname.startsWith('/api/admin/events/') && method === 'DELETE') {
    if (!isAdmin()) return true;
    await ensureAdminSchema();
    const id = Number(pathname.slice('/api/admin/events/'.length));
    if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid event.' });
    const del = await pool.query('DELETE FROM events WHERE id = $1 RETURNING id', [id]);
    if (!del.rows[0]) return sendJson(res, 404, { error: 'Event not found.' });
    return sendJson(res, 200, { ok: true, id, events: await fetchEvents(pool, { publishedOnly: false }) });
  }

  return false;
}

// ---------------------------------------------------------------------------
// Events helpers
// ---------------------------------------------------------------------------

function ymdLocal(d) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function normalizeEventTime(value) {
  const t = String(value || '').trim();
  return /^\d{2}:\d{2}$/.test(t) ? t : '';
}

function posterExt(contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('image/png')) return '.png';
  if (ct.includes('image/webp')) return '.webp';
  if (ct.includes('image/gif')) return '.gif';
  if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return '.jpg';
  return null;
}

async function readRawBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const err = new Error('Image is too large. Please use an image under 8 MB.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function validateEventPayload(body) {
  body = body || {};
  const title = String(body.title || '').trim();
  if (!title) return { error: 'Event title is required.' };
  const date = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'A valid event date is required.' };
  const rawCat = String(body.category || '').trim();
  const category = EVENT_CATEGORIES.includes(rawCat) ? rawCat : 'community';
  const posters = Array.isArray(body.posters)
    ? body.posters.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  return {
    title,
    date,
    category,
    startTime: normalizeEventTime(body.startTime),
    endTime: normalizeEventTime(body.endTime),
    venue: String(body.venue || '').trim(),
    description: String(body.description || '').trim(),
    link: String(body.link || '').trim(),
    published: body.published !== false,
    posters
  };
}

async function savePosters(pool, eventId, urls) {
  await pool.query('DELETE FROM event_posters WHERE event_id = $1', [eventId]);
  const list = (urls || []).filter(Boolean);
  for (let i = 0; i < list.length; i++) {
    await pool.query(
      'INSERT INTO event_posters (event_id, image_url, sort_order) VALUES ($1,$2,$3)',
      [eventId, list[i], i]
    );
  }
}

async function fetchEvents(pool, opts) {
  await ensureAdminSchema();
  const where = opts && opts.publishedOnly ? 'WHERE published = true' : '';
  const { rows } = await pool.query(
    `SELECT id, title, category, to_char(event_date, 'YYYY-MM-DD') AS event_date,
            start_time, end_time, venue, description, event_link, published
       FROM events ${where}
      ORDER BY event_date ASC, start_time ASC`
  );
  const ids = rows.map((r) => r.id);
  const postersByEvent = {};
  const regsByEvent = {};
  if (ids.length) {
    const [pRes, gRes] = await Promise.all([
      pool.query(
        `SELECT event_id, image_url FROM event_posters
          WHERE event_id = ANY($1::int[]) ORDER BY sort_order ASC, id ASC`,
        [ids]
      ),
      pool.query(
        `SELECT event_id, COUNT(*)::int AS c FROM event_registrations
          WHERE event_id = ANY($1::int[]) GROUP BY event_id`,
        [ids]
      )
    ]);
    pRes.rows.forEach((r) => { (postersByEvent[r.event_id] = postersByEvent[r.event_id] || []).push(r.image_url); });
    gRes.rows.forEach((r) => { regsByEvent[r.event_id] = r.c; });
  }
  const today = ymdLocal(new Date());
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category || 'community',
    date: r.event_date,
    startTime: r.start_time || '',
    endTime: r.end_time || '',
    venue: r.venue || '',
    description: r.description || '',
    link: r.event_link || '',
    published: r.published !== false,
    posters: postersByEvent[r.id] || [],
    registrationCount: regsByEvent[r.id] || 0,
    status: r.event_date >= today ? 'upcoming' : 'past'
  }));
}

// ---------------------------------------------------------------------------
// Phase 2 helpers
// ---------------------------------------------------------------------------

const CRM_SEGMENTS = [
  { key: 'all', label: 'All customers', desc: 'Every registered customer' },
  { key: 'new', label: 'New customers', desc: 'Exactly 1 lifetime order' },
  { key: 'regular', label: 'Regular customers', desc: '2–4 lifetime orders' },
  { key: 'repeat', label: 'Repeat customers', desc: '5 or more lifetime orders' },
  { key: 'high_value', label: 'High-value customers', desc: 'Lifetime spend of ₹10,000 or more' },
  { key: 'inactive', label: 'Inactive customers', desc: '1 or fewer orders and no activity for 180+ days' },
  { key: 'cancelled', label: 'Customers with cancellations', desc: 'Has at least one cancelled order' }
];

// Shared projection: customer record + live order stats computed from the
// existing orders table (matched by phone, else by name). The denormalised
// customers.orders/spend/since columns are stale for new signups and new
// orders, so the live linkage is the source of truth for display,
// segmentation and sorting. `since` falls back to the stored value and then
// to the customer's creation date.
const CUSTOMER_BASE_SQL = `
  SELECT c.id, c.name,
         COALESCE(NULLIF(c.phone, ''), live.latest_phone) AS phone,
         c.email,
         COALESCE(NULLIF(c.loc, ''), live.latest_loc)     AS loc,
         c.status, c.internal_notes, c.created_at, c.picture,
         COALESCE(live.linked_orders, 0)    AS orders,
         COALESCE(live.linked_orders, 0)    AS linked_orders,
         COALESCE(live.cancelled_orders, 0) AS cancelled_orders,
         COALESCE(live.spend, 0)            AS spend,
         live.last_order_at                 AS last_order_at,
         COALESCE(NULLIF(c.since, ''),
                  to_char(COALESCE(live.first_order_at, c.created_at), 'Mon YYYY')) AS since
  FROM customers c
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int                                       AS linked_orders,
           COUNT(*) FILTER (WHERE o.status = 'Cancelled')::int AS cancelled_orders,
           COALESCE(SUM(o.amount), 0)                          AS spend,
           MAX(o.created_at)                                   AS last_order_at,
           MIN(o.created_at)                                   AS first_order_at,
           (array_agg(NULLIF(o.customer_phone, '') ORDER BY o.created_at DESC))[1] AS latest_phone,
           (array_agg(NULLIF(o.locality, '')     ORDER BY o.created_at DESC))[1] AS latest_loc
    FROM orders o
    WHERE (o.customer_phone <> '' AND o.customer_phone = c.phone)
       OR (c.name <> '' AND lower(o.customer) = lower(c.name))
  ) live ON true`;

function segmentClause(segment) {
  switch (segment) {
    case 'new': return 'orders = 1';
    case 'regular': return 'orders BETWEEN 2 AND 4';
    case 'repeat': return 'orders >= 5';
    case 'high_value': return 'spend >= 10000';
    case 'inactive': return "orders <= 1 AND created_at <= now() - interval '180 days'";
    case 'cancelled': return 'cancelled_orders >= 1';
    default: return null;
  }
}

function classifySegments(r) {
  const segs = [];
  const orders = Number(r.orders || 0);
  const spend = Number(r.spend || 0);
  if (orders === 1) segs.push('new');
  if (orders >= 2 && orders <= 4) segs.push('regular');
  if (orders >= 5) segs.push('repeat');
  if (spend >= 10000) segs.push('high_value');
  if (Number(r.cancelled_orders || 0) >= 1) segs.push('cancelled');
  if (orders <= 1 && r.created_at && (Date.now() - new Date(r.created_at).getTime()) >= 180 * 86400000) segs.push('inactive');
  return segs;
}

// Live per-segment totals for the CRM chips. Computed in a single pass over
// the same projection used by the list, so the chip counts always match the
// rows (previously the static CRM_SEGMENTS was returned with no count, so
// every chip rendered "0").
async function crmSegmentsWithCounts(pool) {
  const filters = CRM_SEGMENTS.map((s) => {
    const clause = segmentClause(s.key);
    return `COUNT(*) FILTER (WHERE ${clause || 'TRUE'})::int AS "${s.key}"`;
  });
  const { rows } = await pool.query(`SELECT ${filters.join(', ')} FROM (${CUSTOMER_BASE_SQL}) t`);
  const row = rows[0] || {};
  return CRM_SEGMENTS.map((s) => ({ key: s.key, label: s.label, desc: s.desc, count: Number(row[s.key] || 0) }));
}

function rowToCrmCustomer(r) {
  return {
    id: r.id,
    name: r.name || '',
    phone: r.phone || '',
    email: r.email || '',
    loc: r.loc || '',
    orders: Number(r.orders || 0),
    spend: round2(r.spend),
    since: r.since || '',
    status: r.status || 'active',
    internalNotes: r.internal_notes || '',
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    linkedOrders: Number(r.linked_orders || 0),
    cancelledOrders: Number(r.cancelled_orders || 0),
    lastOrderAt: r.last_order_at || null,
    segments: classifySegments(r)
  };
}

function rowToRefund(r) {
  return {
    id: r.id,
    orderId: r.order_id,
    razorpayPaymentId: r.razorpay_payment_id || null,
    razorpayRefundId: r.razorpay_refund_id || null,
    amount: round2(r.amount),
    type: r.type || 'full',
    reason: r.reason || '',
    status: r.status || 'pending',
    admin: r.admin || '',
    notes: r.notes || '',
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
  };
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function int(v) { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; }

function rowToVariant(r) {
  return {
    id: r.id, productId: r.product_id, sku: r.sku, packSize: r.pack_size,
    price: Number(r.price), mrp: Number(r.mrp), stock: Number(r.stock),
    cost: r.cost == null ? 0 : Number(r.cost),
    weight: r.weight == null ? null : Number(r.weight),
    active: r.active !== false, isDefault: r.is_default === true
  };
}

/**
 * Admin order shape — INCLUDES internal_notes and tracking/payment fields.
 * Never returned to customers (that path uses rowToOrder in server.js).
 */
function rowToAdminOrder(r) {
  return {
    id: r.id,
    customer: r.customer,
    customerPhone: r.customer_phone,
    customerEmail: r.customer_email,
    locality: r.locality,
    address: r.address,
    notes: r.notes,
    internalNotes: r.internal_notes || '',
    items: r.items,
    itemDetails: r.item_details || [],
    amount: Number(r.amount),
    paymentStatus: r.payment_status,
    paymentMethod: r.payment_method || '',
    razorpayPaymentId: r.razorpay_payment_id || null,
    paymentCapturedAt: r.payment_captured_at || null,
    status: r.status,
    shippingPartner: r.shipping_partner || '',
    trackingNumber: r.tracking_number || '',
    trackingUrl: r.tracking_url || '',
    dispatchedAt: r.dispatched_at || null,
    deliveredAt: r.delivered_at || null,
    cancelledAt: r.cancelled_at || null,
    cancelledBy: r.cancelled_by || null,
    refundAmount: Number(r.refund_amount || 0),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    userId: r.user_id || null
  };
}

/** Keep products.stock / price / old_price aligned with variant data. */
async function syncProductAggregate(db, productId) {
  await db.query(
    `UPDATE products SET
       stock = COALESCE((SELECT SUM(stock) FROM product_variants WHERE product_id = $1 AND active IS NOT FALSE), 0),
       updated_at = now()
     WHERE id = $1`,
    [productId]
  );
}

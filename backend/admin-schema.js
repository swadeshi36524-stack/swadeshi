/**
 * ============================================================
 * Swadeshi Natural Products — Admin Phase 1 schema migration
 * ============================================================
 *
 * Idempotent, additive-only migration that backs the upgraded admin
 * panel (variants, inventory, stock movement history, order status
 * history and the extra product/order fields the admin UI edits).
 *
 * SAFETY CONTRACT
 *  - Every statement is CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT EXISTS,
 *    so running it repeatedly is harmless.
 *  - It NEVER renames or drops an existing column. `products.id` stays the
 *    SKU / primary key used by the storefront, cart and Razorpay flow.
 *  - `products.stock` and `products.price` remain the aggregate values the
 *    existing checkout transaction already reads/writes, so order placement
 *    keeps working untouched. Variants add granularity on top.
 *  - A single default variant is seeded per product that has none, so the
 *    storefront always has at least one purchasable variant.
 */

const pool = require('./db');

let ready = false;

async function ensureAdminSchema() {
  if (ready) return;

  // ---- products: catalogue + inventory + merchandising + SEO fields ----
  await pool.query(`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS sku TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS subcategory TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS slug TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS short_description TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS cost NUMERIC(10,2) NOT NULL DEFAULT 0;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock INTEGER NOT NULL DEFAULT 5;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS weight NUMERIC(10,3);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS pack_size TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS video_url TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_title TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_description TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_disabled BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS bestseller BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS new_arrival BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS available_from TIMESTAMPTZ;
  `);

  // ---- orders: payment, fulfilment, cancellation and internal notes ----
  await pool.query(`
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT '';
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_captured_at TIMESTAMPTZ;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_partner TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_number TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_url TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS internal_notes TEXT NOT NULL DEFAULT '';
  `);

  // ---- product variants (pack sizes) ----
  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_variants (
      id           SERIAL PRIMARY KEY,
      product_id   TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku          TEXT UNIQUE NOT NULL,
      pack_size    TEXT NOT NULL DEFAULT '',
      price        NUMERIC(10,2) NOT NULL DEFAULT 0,
      mrp          NUMERIC(10,2) NOT NULL DEFAULT 0,
      stock        INTEGER NOT NULL DEFAULT 0,
      weight       NUMERIC(10,3),
      active       BOOLEAN NOT NULL DEFAULT true,
      is_default   BOOLEAN NOT NULL DEFAULT false,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants (product_id);
  `);

  // ---- per-pack cost price ----
  // Each pack size can carry its own purchase cost so inventory valuation and
  // margins are computed per variety, not per product. On first creation the
  // column is backfilled from the product cost so existing packs keep a value.
  const variantCostCol = await pool.query(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'product_variants' AND column_name = 'cost'`
  );
  await pool.query(
    `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS cost NUMERIC(10,2) NOT NULL DEFAULT 0;`
  );
  if (!variantCostCol.rows.length) {
    await pool.query(
      `UPDATE product_variants v SET cost = COALESCE(p.cost, 0)
         FROM products p WHERE v.product_id = p.id`
    );
  }

  // ---- stock movement audit trail (never overwrite stock silently) ----
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stock_movements (
      id          SERIAL PRIMARY KEY,
      product_id  TEXT NOT NULL,
      variant_id  INTEGER,
      change_qty  INTEGER NOT NULL,
      prev_qty    INTEGER,
      new_qty     INTEGER,
      reason      TEXT NOT NULL DEFAULT '',
      type        TEXT NOT NULL DEFAULT 'manual',
      reference   TEXT,
      admin       TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_stock_moves_product ON stock_movements (product_id);
    CREATE INDEX IF NOT EXISTS idx_stock_moves_created ON stock_movements (created_at DESC);
  `);

  // ---- order status history (drives the admin order timeline) ----
  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_status_history (
      id          SERIAL PRIMARY KEY,
      order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      old_status  TEXT,
      new_status  TEXT NOT NULL,
      changed_by  TEXT,
      note        TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_status_hist_order ON order_status_history (order_id, created_at);
  `);

  // ---- seed a default variant for every product that has none ----
  // Mirrors the existing aggregate price/stock so the storefront product page
  // gains a selectable pack size without any change to what is already sold.
  await pool.query(`
    INSERT INTO product_variants (product_id, sku, pack_size, price, mrp, stock, cost, is_default)
    SELECT p.id,
           COALESCE(NULLIF(p.sku, ''), p.id),
           COALESCE(NULLIF(p.pack_size, ''), NULLIF(p.telugu, ''), 'Standard pack'),
           p.price,
           p.old_price,
           p.stock,
           COALESCE(p.cost, 0),
           true
    FROM products p
    WHERE NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id)
    ON CONFLICT (sku) DO NOTHING;
  `);

  // -------------------------------------------------------------------------
  // Phase 2 — Customer CRM + Payments/Refunds
  // -------------------------------------------------------------------------

  // ---- customers: account status + admin-only internal notes ----
  // `orders`/`spend`/`since` are the existing denormalised customer stats and
  // are reused as-is; we only add what the CRM needs on top.
  await pool.query(`
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS internal_notes TEXT NOT NULL DEFAULT '';
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
  `);

  // ---- refunds: full/partial refund records tied to an order ----
  // Reuses orders(id); never duplicates order data. Online refunds are
  // confirmed by Razorpay before status becomes 'processed'; COD refunds are
  // recorded for the manual operational workflow.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refunds (
      id                  SERIAL PRIMARY KEY,
      order_id            TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      razorpay_payment_id TEXT,
      razorpay_refund_id  TEXT,
      amount              NUMERIC(12,2) NOT NULL DEFAULT 0,
      type                TEXT NOT NULL DEFAULT 'full',
      reason              TEXT NOT NULL DEFAULT '',
      status              TEXT NOT NULL DEFAULT 'pending',
      admin               TEXT,
      notes               TEXT NOT NULL DEFAULT '',
      created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_refunds_order ON refunds (order_id);
    CREATE INDEX IF NOT EXISTS idx_refunds_created ON refunds (created_at DESC);
  `);

  // -------------------------------------------------------------------------
  // Events — storefront events managed from the admin panel
  // -------------------------------------------------------------------------
  // Events shown on the customer storefront (/events.html) are no longer
  // hardcoded in the HTML: the admin creates them here, and the public page
  // reads them back. An event automatically moves from "upcoming" to "past"
  // once its date has gone by, so no manual housekeeping is needed.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS events (
      id           SERIAL PRIMARY KEY,
      title        TEXT NOT NULL,
      category     TEXT NOT NULL DEFAULT 'community',
      event_date   DATE NOT NULL,
      start_time   TEXT NOT NULL DEFAULT '',
      end_time     TEXT NOT NULL DEFAULT '',
      venue        TEXT NOT NULL DEFAULT '',
      description  TEXT NOT NULL DEFAULT '',
      event_link   TEXT NOT NULL DEFAULT '',
      published    BOOLEAN NOT NULL DEFAULT true,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_events_date ON events (event_date DESC);
  `);

  // Idempotent column add for databases created before the drive link existed.
  await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS event_link TEXT NOT NULL DEFAULT '';`);

  // Multiple posters per event (shown as a carousel on the storefront).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS event_posters (
      id          SERIAL PRIMARY KEY,
      event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      image_url   TEXT NOT NULL,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_event_posters_event ON event_posters (event_id, sort_order);
  `);

  // Registrations captured by the in-page signup form on the storefront.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS event_registrations (
      id          SERIAL PRIMARY KEY,
      event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      email       TEXT NOT NULL DEFAULT '',
      phone       TEXT NOT NULL DEFAULT '',
      gender      TEXT NOT NULL DEFAULT '',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_event_regs_event ON event_registrations (event_id, created_at DESC);
  `);

  // Seed the previously hardcoded Swadeshi Goshala Vanabhojana event exactly
  // once (only when the events table is still empty), so its content isn't lost
  // when it moves to the new data-driven page. It will appear under "Past
  // events" because its date has already passed.
  await pool.query(`
    INSERT INTO events (title, category, event_date, start_time, end_time, venue, description, published)
    SELECT
      'Swadeshi Goshala Vanabhojana',
      'community',
      DATE '2026-12-05',
      '17:30',
      '19:30',
      'Deshi Goshala, Jameel Pur, Kishan Gutta, Hyderabad',
      'A traditional picnic celebration with heritage foods, cultural games, devotional programs, and Ayurvedic wellness sessions. Experience spirituality, taste, health, and happiness all together.',
      true
    WHERE NOT EXISTS (SELECT 1 FROM events);
  `);

  await pool.query(`
    INSERT INTO event_posters (event_id, image_url, sort_order)
    SELECT e.id, '/images/goshala-vanabhojana-poster.jpeg', 0
    FROM events e
    WHERE e.title = 'Swadeshi Goshala Vanabhojana'
      AND NOT EXISTS (
        SELECT 1 FROM event_posters p WHERE p.event_id = e.id
      );
  `);

  ready = true;
  console.log('[AdminSchema] Phase 1 + Phase 2 tables and columns ensured.');
  console.log('[AdminSchema] Events tables ensured.');
}

module.exports = { ensureAdminSchema };

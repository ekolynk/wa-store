import { neon } from '@neondatabase/serverless'

/**
 * Keep the first-run Windows test build self-initializing. These idempotent
 * DDL statements mirror server/db/schema.ts and safely widen legacy phone IDs
 * to support GoWA phone JIDs and LIDs.
 */
export default defineNitroPlugin(async () => {
  const url = process.env.DATABASE_URL
  if (!url) {
    console.warn('[db] DATABASE_URL is missing; database initialization skipped')
    return
  }

  const sql = neon(url)
  await sql`CREATE TABLE IF NOT EXISTS products (
    id serial PRIMARY KEY,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    price_cents integer NOT NULL,
    currency varchar(3) NOT NULL DEFAULT 'USD',
    image_url text,
    stock integer NOT NULL DEFAULT 0,
    active boolean NOT NULL DEFAULT true,
    created_at timestamp NOT NULL DEFAULT now()
  )`
  await sql`CREATE TABLE IF NOT EXISTS customers (
    id serial PRIMARY KEY,
    wa_id varchar(128) NOT NULL UNIQUE,
    name text,
    created_at timestamp NOT NULL DEFAULT now()
  )`
  await sql`ALTER TABLE customers ALTER COLUMN wa_id TYPE varchar(128)`
  await sql`CREATE TABLE IF NOT EXISTS messages (
    id serial PRIMARY KEY,
    customer_id integer NOT NULL REFERENCES customers(id),
    role varchar(10) NOT NULL,
    content text NOT NULL,
    wa_message_id varchar(128) UNIQUE,
    created_at timestamp NOT NULL DEFAULT now()
  )`
  await sql`CREATE TABLE IF NOT EXISTS cart_items (
    id serial PRIMARY KEY,
    customer_id integer NOT NULL REFERENCES customers(id),
    product_id integer NOT NULL REFERENCES products(id),
    quantity integer NOT NULL DEFAULT 1,
    CONSTRAINT cart_items_customer_product_unique UNIQUE (customer_id, product_id)
  )`
  await sql`CREATE TABLE IF NOT EXISTS orders (
    id serial PRIMARY KEY,
    customer_id integer NOT NULL REFERENCES customers(id),
    status varchar(20) NOT NULL DEFAULT 'pending',
    total_cents integer NOT NULL,
    currency varchar(3) NOT NULL DEFAULT 'USD',
    created_at timestamp NOT NULL DEFAULT now()
  )`
  await sql`CREATE TABLE IF NOT EXISTS order_items (
    id serial PRIMARY KEY,
    order_id integer NOT NULL REFERENCES orders(id),
    product_id integer NOT NULL REFERENCES products(id),
    quantity integer NOT NULL,
    price_cents integer NOT NULL
  )`
  console.log('[db] schema initialized')
})

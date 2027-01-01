import { integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'

const id = () => integer('id').primaryKey({ autoIncrement: true })
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`)

export const products = sqliteTable('products', {
  id: id(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  priceCents: integer('price_cents').notNull(),
  currency: text('currency').notNull().default('IDR'),
  imageUrl: text('image_url'),
  stock: integer('stock').notNull().default(0),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
})

export const customers = sqliteTable('customers', {
  id: id(),
  waId: text('wa_id').notNull().unique(),
  name: text('name'),
  createdAt: createdAt(),
})

export const messages = sqliteTable('messages', {
  id: id(),
  customerId: integer('customer_id').notNull().references(() => customers.id),
  role: text('role').notNull().$type<'user' | 'assistant'>(),
  content: text('content').notNull(),
  waMessageId: text('wa_message_id').unique(),
  createdAt: createdAt(),
})

export const cartItems = sqliteTable('cart_items', {
  id: id(),
  customerId: integer('customer_id').notNull().references(() => customers.id),
  productId: integer('product_id').notNull().references(() => products.id),
  quantity: integer('quantity').notNull().default(1),
}, table => [unique().on(table.customerId, table.productId)])

export const orders = sqliteTable('orders', {
  id: id(),
  customerId: integer('customer_id').notNull().references(() => customers.id),
  status: text('status').notNull().default('pending')
    .$type<'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'>(),
  totalCents: integer('total_cents').notNull(),
  currency: text('currency').notNull().default('IDR'),
  createdAt: createdAt(),
})

export const orderItems = sqliteTable('order_items', {
  id: id(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  productId: integer('product_id').notNull().references(() => products.id),
  quantity: integer('quantity').notNull(),
  priceCents: integer('price_cents').notNull(),
})

import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import * as schema from './schema'

let client: Database.Database | undefined
let db: ReturnType<typeof createDb> | undefined

function createDb() {
  const filename = resolve(process.env.WA_STORE_DB_PATH || '.data/wa-store.sqlite')
  mkdirSync(dirname(filename), { recursive: true })
  client = new Database(filename)
  client.pragma('journal_mode = WAL')
  client.pragma('foreign_keys = ON')
  return drizzle(client, { schema })
}

export function useDb() {
  db ??= createDb()
  return db
}

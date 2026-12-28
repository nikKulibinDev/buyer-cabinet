import { join } from 'node:path'
import { runner } from 'node-pg-migrate'
import { readConfig } from './config.ts'

export async function migrate(databaseUrl: string, log: (message: string) => void = () => {}) {
  await runner({
    databaseUrl,
    dir: join(import.meta.dirname, '../migrations'),
    migrationsTable: 'migrations',
    direction: 'up',
    log,
  })
}

if (import.meta.main) {
  await migrate(readConfig().databaseUrl, console.log)
}

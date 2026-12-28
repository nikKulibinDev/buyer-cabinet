import { join } from 'node:path'
import { runner } from 'node-pg-migrate'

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
  if (!process.env.DATABASE_URL) throw new Error('Не задана переменная DATABASE_URL')
  await migrate(process.env.DATABASE_URL, console.log)
}

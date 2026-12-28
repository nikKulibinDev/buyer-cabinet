import { buildApp } from './app.ts'
import { readConfig } from './config.ts'
import { createPool } from './db.ts'

const config = readConfig()
const pool = createPool(config.databaseUrl)
const app = await buildApp({ ...config, pool, logger: true })

// Без обработчика обрыв простаивающего соединения с базой завершил бы процесс.
pool.on('error', (error) => app.log.error(error, 'Соединение с базой оборвалось'))
app.addHook('onClose', () => pool.end())

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void app.close())
}

await app.listen({ host: '0.0.0.0', port: config.port })

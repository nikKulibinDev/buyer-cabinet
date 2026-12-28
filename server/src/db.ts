import pg from 'pg'

// bigint приходит из драйвера строкой. Наши копейки далеки от предела точности number (9·10^15).
pg.types.setTypeParser(pg.types.builtins.INT8, Number)

export type Db = pg.Pool | pg.PoolClient

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  })
}

export async function inTransaction<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  let broken: Error | undefined
  // Занятое соединение пул не слушает: без обработчика обрыв посреди транзакции завершил бы процесс.
  const onError = (error: Error) => {
    broken = error
  }
  client.on('error', onError)
  try {
    await client.query('begin')
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback').catch((rollbackError: Error) => {
      broken = rollbackError
    })
    throw error
  } finally {
    // Соединение, на котором не прошёл rollback, в пул не возвращаем.
    client.off('error', onError)
    client.release(broken)
  }
}

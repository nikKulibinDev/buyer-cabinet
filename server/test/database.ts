import pg from 'pg'
import type { TestProject } from 'vitest/node'
import { migrate } from '../src/migrate.ts'

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string
  }
}

const SERVER_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://cabinet:local@127.0.0.1:54329/postgres'

/** Каждый прогон получает новую базу: данные разработчика не задеты, миграции проверены с нуля. */
export default async function setup(project: TestProject) {
  const name = `cabinet_test_${process.pid}`
  const server = new pg.Client(SERVER_URL)
  await server.connect()
  await server.query(`create database ${name}`)

  const url = new URL(SERVER_URL)
  url.pathname = name
  await migrate(url.href)
  project.provide('databaseUrl', url.href)

  return async () => {
    await server.query(`drop database ${name} with (force)`)
    await server.end()
  }
}

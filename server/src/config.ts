/** Настройки из переменных окружения. Описание каждой — в `.env.example`. */
export function readConfig(env = process.env) {
  if (!env.DATABASE_URL) throw new Error('Не задана переменная DATABASE_URL')
  return {
    databaseUrl: env.DATABASE_URL,
    port: Number(env.PORT ?? 3000),
    demoMode: env.DEMO_MODE === 'true',
    corsOrigins: env.CORS_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? [],
    trustProxy: env.TRUST_PROXY || false,
    webDir: env.WEB_DIR || undefined,
  }
}

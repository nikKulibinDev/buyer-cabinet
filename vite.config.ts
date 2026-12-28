import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Относительные пути: одна и та же сборка работает и в корне домена, и в подпапке.
  base: './',
  plugins: [react()],
  // Тесты сервера живут в server/ и требуют PostgreSQL, здесь только интерфейс.
  test: { include: ['src/**/*.test.{ts,tsx}'] },
})

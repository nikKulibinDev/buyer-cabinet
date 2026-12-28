# Интерфейс: собираем статические файлы. API будет на том же адресе, поэтому путь относительный.
FROM node:24-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_API_URL=/api
RUN npm run build

# Сервер: только рабочие зависимости.
FROM node:24-alpine AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

# Итоговый образ. Сборка серверу не нужна: Node 24 сам выполняет TypeScript.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 WEB_DIR=/app/web
COPY package.json ./
COPY src/model src/model
COPY src/data src/data
COPY public/invoice-demo.pdf public/
COPY server/package.json server/
COPY server/migrations server/migrations
COPY server/src server/src
COPY --from=server-deps /app/server/node_modules server/node_modules
COPY --from=web /app/dist web
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/src/main.ts"]

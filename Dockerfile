FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# npm waits 5 minutes on a stalled registry connection and then gives up. Fail fast and try again.
RUN for attempt in 1 2 3; do \
      npm ci --no-audit --no-fund --fetch-timeout=60000 && exit 0; \
      echo "npm ci failed (attempt $attempt), retrying" >&2; sleep 15; \
    done; exit 1
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV HOST=0.0.0.0 PORT=3000 JULEBRUS_DB=/data/julebrus.sqlite
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "server/index.ts"]

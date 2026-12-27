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

# The base image ships neither Node.js' own license nor the texts of the licenses its Alpine packages name.
# Read from what is installed, so a new base image brings its own list; a missing text stops the build.
FROM node:24-alpine AS licenses
WORKDIR /licenses
RUN apk list --installed > alpine-packages.txt \
  && wget -T 60 -qO node.txt "https://raw.githubusercontent.com/nodejs/node/$(node -v)/LICENSE" \
  && apk add --no-cache spdx-licenses-text \
  && for id in $(sed 's/.*} (\(.*\)) \[installed\]$/\1/; s/[()]/ /g; s/ AND \| OR \| WITH / /g' alpine-packages.txt); do \
       cp "/usr/share/spdx/text/$id.txt" . || exit 1; \
     done

FROM node:24-alpine
WORKDIR /app
ENV HOST=0.0.0.0 PORT=3000 JULEBRUS_DB=/data/julebrus.sqlite
COPY package.json LICENSE ./
COPY --from=licenses /licenses ./licenses
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "server/index.ts"]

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

# The base image ships neither Node.js' own license nor the texts of the licenses its Alpine packages name, and
# does not say where the packages' source is. Read from what is installed, so a new base image brings its own list.
FROM node:24-alpine AS licenses
WORKDIR /licenses
RUN cp /lib/apk/db/installed /tmp/installed
# shortcut: every package's recipe is looked for in "main", change it if the base image takes one from "community".
RUN { printf '%s\n' \
        "These Alpine Linux packages come with the official Node.js image and are not modified here." \
        "" \
        "Each one is listed with its version, its license and its recipe (APKBUILD) in Alpine's aports repository," \
        "at the commit apk records for the package. The recipe names the original source under \"source\". The patches" \
        "are in the same folder of https://gitlab.alpinelinux.org/alpine/aports at that commit. Alpine also keeps the" \
        "original archives at https://distfiles.alpinelinux.org/distfiles/v$(cut -d. -f1,2 /etc/alpine-release)/" \
        "" \
      && awk '/^$/ { \
          if (!f["P"] || !f["V"] || !f["L"] || !f["o"] || !f["c"]) exit 1; \
          print f["P"] " " f["V"] " (" f["L"] ")"; \
          print "  https://gitlab.alpinelinux.org/alpine/aports/-/raw/" f["c"] "/main/" f["o"] "/APKBUILD"; \
          split("", f); next \
        } { f[substr($0, 1, 1)] = substr($0, 3) }' /tmp/installed; \
    } > alpine-packages.txt
RUN for attempt in 1 2 3; do \
      wget -T 60 -qO node.txt "https://raw.githubusercontent.com/nodejs/node/$(node -v)/LICENSE" \
        && apk add --no-cache --timeout 60 spdx-licenses-text && exit 0; \
      echo "Fetching license texts failed (attempt $attempt), retrying" >&2; sleep 15; \
    done; exit 1
RUN for id in $(sed -n 's/^L://p' /tmp/installed | sed 's/[()]/ /g; s/ AND \| OR \| WITH / /g'); do \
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

# مُنت‌آموز (MontAmooz) production images.
#
# Default target (app):   docker build -t montamooz-app .
# Classroom service:      docker build --target classroom -t montamooz-classroom .
# OCR worker:             docker build --target worker -t montamooz-ocr-worker .
# Or simply:              docker compose build
#
# Multi-stage: deps -> build -> classroom / runtime -> worker / run. Next.js
# `output: "standalone"` keeps the runtime image small; SQLite data and uploads
# live on mounted volumes (/app/data, /app/uploads), never inside the image.

# ---------- deps: install once, cached on package.json + bun.lock ----------
FROM oven/bun:1 AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY prisma ./prisma
RUN bunx prisma generate

# ---------- build: Next.js standalone output + first-boot SQL ----------
FROM oven/bun:1 AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Build-time placeholders only. They never reach the runtime image: each
# stage starts clean and only the artifacts below are copied forward.
ENV NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL=file:/tmp/build.db \
    AUTH_SECRET=build-time-placeholder-min-16-chars
RUN bun run build

# Plain SQL for the first boot of an empty SQLite volume (applied by
# scripts/sqlite-tool.ts on bun:sqlite in the runtime entrypoint). Regenerated
# from the schema on every build.
# Schema migrations are the only schema path: the build fails when
# prisma/migrations drifts from prisma/schema.prisma (exit code 2).
RUN bunx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --exit-code

# ---------- classroom: socket.io mini-service (:3003) ----------
FROM oven/bun:1-slim AS classroom
WORKDIR /app
COPY mini-services/classroom-service/package.json mini-services/classroom-service/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY mini-services/classroom-service/index.ts ./
ENV NODE_ENV=production
USER bun
EXPOSE 3003
CMD ["bun", "index.ts"]

# ---------- runtime: shared app + worker base ----------
FROM oven/bun:1-slim AS runtime
WORKDIR /app
# No apt layer: oven/bun:1-slim already ships ca-certificates, and every SQLite
# operation (first-boot init, backup, restore, integrity) goes through
# scripts/sqlite-tool.ts on bun:sqlite instead of the sqlite3 CLI.

COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public

# Prisma runtime: the generated client + query engine are not traced into
# .next/standalone by the bundler, so copy them explicitly.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma/client ./node_modules/@prisma/client

# Applied migrations + schema + the opt-in demo seed and its imports.
COPY --from=build /app/prisma/migrations ./prisma/migrations
COPY --from=build /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /app/prisma/seed.ts ./prisma/seed.ts
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json ./tsconfig.json

# Ops helpers inside the container (backup/restore against the mounted volume).
COPY scripts/backup-db.sh scripts/restore-db.sh scripts/restore-drill.sh scripts/sqlite-tool.ts scripts/migrate-db.ts ./scripts/

# Runtime entrypoint: keep it inline so the deployment asset list stays minimal.
# - migrations      -> applied in order (transactional, recorded); a fresh volume
#                      gets the full schema from the baseline migration
# - SEED_DEMO=true  -> seed demo data only on the first boot of an empty volume
# - otherwise       -> start the standalone server
RUN printf '%s\n' \
        '#!/bin/sh' \
        'set -eu' \
        'DB_FILE="${DATABASE_URL:-file:/app/data/montamooz.db}"' \
        'DB_FILE="${DB_FILE#file:}"' \
        'mkdir -p "$(dirname "$DB_FILE")"' \
        'fresh=false' \
        'if [ ! -s "$DB_FILE" ]; then fresh=true; fi' \
        'bun /app/scripts/migrate-db.ts "$DB_FILE" /app/prisma/migrations' \
        'if [ "$fresh" = "true" ] && [ "${SEED_DEMO:-false}" = "true" ]; then' \
        '    echo "[entrypoint] SEED_DEMO=true -> seeding demo data (never enable in production)"' \
        '    bun /app/prisma/seed.ts' \
        'fi' \
        'exec bun server.js' \
    > /app/docker-entrypoint.sh \
    && chmod +x /app/docker-entrypoint.sh \
    && mkdir -p /app/data /app/uploads \
    && chown -R bun:bun /app/data /app/uploads /app/docker-entrypoint.sh

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

USER bun

# ---------- worker: OCR worker (:3004 readiness, no public port) ----------
# Same runtime as the app plus what the worker needs and the Next standalone
# output does not carry: poppler for PDF page rendering, sharp + its platform
# binaries (native, cannot be bundled), and the worker entry itself.
FROM runtime AS worker
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules/sharp ./node_modules/sharp
COPY --from=build /app/node_modules/@img ./node_modules/@img
COPY --from=build /app/mini-services/ocr-worker ./mini-services/ocr-worker
RUN chown -R bun:bun /app/mini-services
USER bun
EXPOSE 3004
ENTRYPOINT ["bun", "mini-services/ocr-worker/index.ts"]

# ---------- run: app runtime (final stage = default build target) ----------
FROM runtime AS run
ENV PORT=3000 \
    HOSTNAME=0.0.0.0
EXPOSE 3000
ENTRYPOINT ["/app/docker-entrypoint.sh"]

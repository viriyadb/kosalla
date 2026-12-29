# Image web Kosalla (Next.js, pnpm workspace).
# Build context = ROOT repo:  docker build -f apps/client/Dockerfile .
# NEXT_PUBLIC_* di-bake saat build -> ganti domain API = ganti build arg lalu build ulang.

ARG NODE_IMAGE=node:22-alpine

# ---------- tahap 1: install dependensi + build ----------
FROM ${NODE_IMAGE} AS build
RUN apk add --no-cache libc6-compat
ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/usr/local/share/corepack \
    CI=true
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /app

# Manifest dulu agar layer install ter-cache selama lockfile tidak berubah
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/client/package.json apps/client/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile

COPY apps/client apps/client
COPY packages/shared packages/shared

ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_API_BASE_URL
# Kunci situs captcha (publik). Kosong = kotak captcha tidak tampil; RECAPTCHA_SECRET_KEY di API juga harus kosong.
ARG NEXT_PUBLIC_RECAPTCHA_SITE_KEY=
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL} \
    NEXT_PUBLIC_RECAPTCHA_SITE_KEY=${NEXT_PUBLIC_RECAPTCHA_SITE_KEY}

RUN test -n "$NEXT_PUBLIC_API_URL" || { echo "Build arg NEXT_PUBLIC_API_URL wajib diisi" >&2; exit 1; } \
 && test -n "$NEXT_PUBLIC_API_BASE_URL" || { echo "Build arg NEXT_PUBLIC_API_BASE_URL wajib diisi" >&2; exit 1; }
RUN pnpm -C apps/client build

# ---------- tahap 2: runtime ----------
FROM ${NODE_IMAGE} AS runtime
RUN apk add --no-cache libc6-compat
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/usr/local/share/corepack \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /app

COPY --from=build --chown=node:node /app /app

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1

CMD ["pnpm", "-C", "apps/client", "start"]

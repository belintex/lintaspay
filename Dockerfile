# --- build stage -------------------------------------------------------------
FROM node:22-alpine AS build

WORKDIR /app

# Transient registry drops (ECONNRESET) are common on WSL/Docker Desktop; retry hard.
ENV NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=20000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000 \
    NPM_CONFIG_FETCH_TIMEOUT=300000 \
    NPM_CONFIG_MAXSOCKETS=10

COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build \
    && npm prune --omit=dev \
    && npm cache clean --force

# --- runtime stage -----------------------------------------------------------
FROM node:22-alpine AS runtime

ENV NODE_ENV=production

WORKDIR /app

# `dumb-init` reaps zombies and forwards SIGTERM, so the graceful shutdown hooks
# in the application actually run when the container is stopped.
RUN apk add --no-cache dumb-init

# Reuse production node_modules from the build stage so we only hit the registry once.
COPY package.json package-lock.json .npmrc ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY database ./database
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && chown -R node:node /app

USER node

EXPOSE 3000

# node runs as the direct child of dumb-init, with no npm shim in between, so
# SIGTERM reaches the process that owns the graceful shutdown hooks.
ENTRYPOINT ["dumb-init", "--", "./docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]

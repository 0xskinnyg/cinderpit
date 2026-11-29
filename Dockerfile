# syntax=docker/dockerfile:1

# ---- build: install everything, build the web bundle, make a production-only server tree
FROM node:22-slim AS build
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build
# pnpm 9: deploy copies the workspace packages and installs production deps only.
# (pnpm 10 needs different deploy flags; keep the pinned version above in step with this line.)
RUN pnpm --filter @cinderpit/server deploy --prod /out/server

# ---- runtime: no pnpm, no dev dependencies, non-root
FROM node:22-slim AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    WEB_DIST_DIR=/app/web
WORKDIR /app/server
COPY --from=build --chown=node:node /out/server /app/server
COPY --from=build --chown=node:node /repo/apps/web/dist /app/web
USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "src/start.ts"]

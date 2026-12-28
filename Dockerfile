# Build from the repository root. The MCP package shares the dataset's validators.
FROM node:22-bookworm-slim AS build
WORKDIR /app/mcp
COPY mcp/package.json mcp/package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY mcp/tsconfig.json ./
COPY mcp/scripts/build.mjs ./scripts/
COPY mcp/src/ ./src/
COPY scripts/pricing-data.mjs scripts/provider_reference.mjs /app/scripts/
COPY LICENSE /app/
COPY data/LICENSE data/latest-daily-min.json /app/data/
COPY data/history/daily-min-history.csv /app/data/history/
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/mcp/package.json ./mcp/
COPY --from=build /app/mcp/node_modules/ ./mcp/node_modules/
COPY --from=build /app/mcp/dist/ ./mcp/dist/
USER node
CMD ["node", "mcp/dist/index.js"]

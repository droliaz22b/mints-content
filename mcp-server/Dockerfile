FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
# Snapshot dependency vulnerabilities for the /status page (non-fatal, needs the lockfile).
RUN npm audit --json > audit.json || true
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/audit.json ./audit.json
COPY package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/index.js"]

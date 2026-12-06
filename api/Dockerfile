FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY api/package*.json ./
RUN --mount=type=secret,id=proxy_ca \
    if [ -r /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    npm ci
COPY api/prisma ./prisma
COPY api/prisma.config.ts api/tsconfig.json ./
COPY api/src ./src
COPY api/scripts ./scripts
RUN npm run generate && npm run build
FROM node:24-bookworm-slim
WORKDIR /app/api
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./
COPY --from=build /app/prisma ./prisma
COPY api/prisma.config.ts ./
COPY backend/caption-styles.config.json /app/backend/caption-styles.config.json
RUN chmod -R a+rX /app/backend /app/api/dist /app/api/prisma /app/api/package.json /app/api/prisma.config.ts
USER node
CMD ["node", "dist/server.js"]

# ARKO-WEB backend — used by Railway (railway.json → builder DOCKERFILE)
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Optional: put a TTF here and set PDF_FONT_PATH=/app/fonts/DejaVuSans.ttf for full Turkish characters in PDFs.
RUN mkdir -p /app/fonts
CMD ["node", "dist/index.js"]

FROM node:22-bookworm-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends procps ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
RUN npx playwright install-deps chromium
RUN npx playwright install chromium
COPY . .
RUN npm run build && mkdir -p /app/storage && chown -R node:node /app/storage /app/.next
ENV NODE_ENV=production SCANLY_DB_PATH=/app/storage/scanly.sqlite
USER node
CMD ["npm", "start"]

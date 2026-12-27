FROM node:22-alpine

# Install timezone database so Luxon resolves Asia/Kolkata accurately
RUN apk add --no-cache tzdata
ENV TZ=Asia/Kolkata

WORKDIR /app

# Install full dependencies so pm2-runtime is available for controlled auto-restarts
COPY package.json package-lock.json ./
RUN npm ci

COPY src ./src
COPY ecosystem.config.js ./ecosystem.config.js
COPY docker-entrypoint.sh ./docker-entrypoint.sh

# Normalize line endings in case repo was checked out on Windows
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && \
    chmod +x /app/docker-entrypoint.sh && \
    mkdir -p /app/uploads

EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/system/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/app/docker-entrypoint.sh"]

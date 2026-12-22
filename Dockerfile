FROM node:22-alpine
WORKDIR /app
COPY package.json index.html styles.css favicon.svg ./
COPY src ./src
COPY data ./data
COPY scripts/serve.mjs ./scripts/
ENV PORT=3000
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/" || exit 1
CMD ["node", "scripts/serve.mjs"]

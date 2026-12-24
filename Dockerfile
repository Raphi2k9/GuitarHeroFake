# Multiplayer-Server als kleines Image. Anleitung: docs/server.md
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Ohne Installationsskripte: Electron würde sonst über 100 MB nachladen, die der Server nicht braucht.
RUN npm ci --ignore-scripts
COPY src ./src
RUN npm run build:server

FROM node:22-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /app/dist/server.cjs ./
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --start-interval=1s \
  CMD wget -qO /dev/null "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "server.cjs"]

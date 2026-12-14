# Holonet achievements bot
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY achievements.json ./
COPY src ./src
USER node
ENV DATA_DIR=/data
CMD ["node", "src/bot.js"]

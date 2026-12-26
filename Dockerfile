FROM node:24-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8787
ENV DATA_DIR=/app/data
EXPOSE 8787
VOLUME ["/app/data"]

CMD ["npm", "start"]

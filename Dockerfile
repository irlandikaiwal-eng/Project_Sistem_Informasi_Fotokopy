# Dockerfile untuk publikasi di Back4app Containers (atau hosting Docker lain)
FROM node:20-alpine

WORKDIR /app

# Aplikasi tidak memakai paket tambahan, cukup salin file yang diperlukan
COPY package.json server.js ./
COPY dist ./dist

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

CMD ["node", "server.js"]

FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY bin ./bin
ENTRYPOINT ["node", "bin/memviva.js", "serve-mcp"]

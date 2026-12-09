FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
COPY sql ./sql
USER node
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "src/server.js"]

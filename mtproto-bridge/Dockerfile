FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY server.js ./server.js
ENV NODE_ENV=production PORT=8788
RUN chown -R node:node /app
USER node
EXPOSE 8788
CMD ["npm","start"]

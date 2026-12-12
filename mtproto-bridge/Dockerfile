FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY server.js ./server.js
ENV NODE_ENV=production PORT=8788 SESSION_FILE=/data/session.enc
RUN mkdir -p /data && chown -R node:node /app /data
USER node
EXPOSE 8788
CMD ["npm","start"]

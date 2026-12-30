FROM node:26-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

COPY --chown=node:node . .

RUN chown -R node:node /app

ENV NODE_ENV=production

USER node

EXPOSE 5000

CMD ["npm", "start"]
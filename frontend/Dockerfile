FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
RUN apk add --no-cache openssl
# nginx.conf vira template: a imagem substitui ${PUBLIC_HTTPS_PORT} ao iniciar
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY docker/proxy.inc /etc/nginx/conf.d/proxy.inc
COPY docker/05-certificado.sh /docker-entrypoint.d/05-certificado.sh
COPY --from=build /app/dist /usr/share/nginx/html
ENV PUBLIC_HTTPS_PORT=443 NGINX_ENVSUBST_FILTER=PUBLIC_
EXPOSE 80 443

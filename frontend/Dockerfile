# syntax=docker/dockerfile:1

###############################################################################
# Stage 1: build the React SPA (Vite + TypeScript).
###############################################################################
FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
# `npm ci` is fast and reproducible when the lockfile is in sync; fall back to
# `npm install` if it fails (e.g. package-lock.json drift) so a stale lockfile
# never blocks the build.
RUN npm ci || npm install

COPY . .

# AI assessor (optional). These become `import.meta.env.VITE_*` at build time.
# Leave VITE_AI_ENDPOINT empty to keep the AI assessor disabled.
ARG VITE_AI_ENDPOINT=
ARG VITE_AI_PROVIDER=gemini
ENV VITE_AI_ENDPOINT=$VITE_AI_ENDPOINT \
    VITE_AI_PROVIDER=$VITE_AI_PROVIDER

RUN npm run build

###############################################################################
# Stage 2: serve the SPA with nginx and proxy /api + /sanctum to php-fpm.
###############################################################################
FROM nginx:1.27-alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

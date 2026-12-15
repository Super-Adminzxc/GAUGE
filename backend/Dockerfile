# syntax=docker/dockerfile:1

###############################################################################
# Stage 1: resolve production PHP dependencies with Composer (keeps Composer
# out of the final image).
###############################################################################
FROM composer:2 AS vendor

WORKDIR /app

# Install production dependencies only. `--no-scripts` skips the
# post-autoload-dump hooks (package:discover) — the entrypoint re-runs them at
# container start so they run against the final PHP runtime.
COPY composer.json composer.lock ./
RUN composer install \
    --no-dev \
    --no-interaction \
    --prefer-dist \
    --no-scripts \
    --no-progress \
    --optimize-autoloader

###############################################################################
# Stage 2: PHP-FPM runtime with Nmap, a JVM, and OWASP ZAP.
###############################################################################
FROM php:8.4-fpm-bookworm AS app

# System packages:
#   libsqlite3-dev / libonig-dev -> PHP pdo_sqlite/sqlite3 + mbstring
#   nmap                         -> live Nmap scanning
#   openjdk-17-jre-headless      -> JVM required by OWASP ZAP
#   unzip / curl / ca-certificates -> ZAP download and extraction
RUN apt-get update && apt-get install -y --no-install-recommends \
        libsqlite3-dev \
        libonig-dev \
        nmap \
        openjdk-17-jre-headless \
        unzip \
        curl \
        ca-certificates \
    && docker-php-ext-install -j"$(nproc)" pdo_sqlite sqlite3 mbstring pcntl \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# OWASP ZAP (server-side scanner). Extracted under /opt/zaproxy so the backend's
# built-in path detection finds it; ZAP_PATH is also set explicitly in compose.
ARG ZAP_VERSION=2.17.1
RUN curl -fL -A gauge-setup \
        "https://github.com/zaproxy/zaproxy/releases/download/v${ZAP_VERSION}/ZAP_${ZAP_VERSION}_Core.zip" \
        -o /tmp/zap.zip \
    && mkdir -p /opt/zaproxy \
    && unzip -q /tmp/zap.zip -d /opt/zaproxy \
    && rm /tmp/zap.zip \
    && chmod +x "/opt/zaproxy/ZAP_${ZAP_VERSION}/zap.sh"

WORKDIR /var/www/html

# Application source + resolved vendor directory.
COPY . .
COPY --from=vendor /app/vendor ./vendor

# Runtime directories (overlaid by a persistent volume at run time).
RUN mkdir -p \
        storage/framework/sessions \
        storage/framework/views \
        storage/framework/cache \
        storage/logs \
        storage/app/scans \
        storage/app/tmp \
        storage/app/zap-runs \
        storage/app/nmap-runs \
        storage/app/private \
        storage/app/public \
    && chown -R www-data:www-data storage bootstrap/cache

# php-fpm pool overrides: listen on all interfaces + keep the environment so
# Laravel's env() and the spawned scanner workers inherit PATH, JAVA_HOME, etc.
COPY php-fpm.d/zz-gauge.conf /usr/local/etc/php-fpm.d/zz-gauge.conf

# Entrypoint: migrate + seed the SQLite database, then start php-fpm.
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint
RUN chmod +x /usr/local/bin/docker-entrypoint

EXPOSE 9000

ENTRYPOINT ["docker-entrypoint"]
CMD ["php-fpm"]

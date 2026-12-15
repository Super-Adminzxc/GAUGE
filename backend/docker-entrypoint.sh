#!/bin/sh
set -e

cd /var/www/html

# Create runtime directories. Some already exist from the image build, but a
# freshly-created volume starts empty, so re-create them here.
mkdir -p \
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
    bootstrap/cache

# Ensure the SQLite database file exists, then migrate and seed. Both are
# idempotent, so this is safe on every container start.
DB_FILE="${DB_DATABASE:-/var/www/html/storage/app/database.sqlite}"
mkdir -p "$(dirname "$DB_FILE")"
if [ ! -f "$DB_FILE" ]; then
    touch "$DB_FILE"
fi

php artisan package:discover --ansi
php artisan migrate --force
php artisan db:seed --force

# Hand runtime files back to the web user before php-fpm starts.
chown -R www-data:www-data storage bootstrap/cache

exec "$@"

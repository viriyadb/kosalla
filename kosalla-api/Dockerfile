# Image Laravel Kosalla API (PHP 8.2 + Apache).
# Satu image dipakai 3 layanan compose: api / worker / scheduler (dibedakan env ROLE).
# Build context: folder kosalla-api/

# ---------- tahap 1: dependensi Composer ----------
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist --ignore-platform-reqs
COPY . .
RUN composer dump-autoload --no-dev --optimize --no-scripts

# ---------- tahap 2: runtime ----------
FROM php:8.2-apache

# Ekstensi PHP: Postgres, gd (dompdf/excel), zip (excel), intl, bcmath, opcache.
# postgresql-client: migrate pada DB kosong memuat database/schema/pgsql-schema.sql lewat psql.
COPY --from=mlocati/php-extension-installer:2 /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_pgsql pgsql gd zip intl bcmath opcache \
 && apt-get update \
 && apt-get install -y --no-install-recommends curl postgresql-client \
 && rm -rf /var/lib/apt/lists/*

ENV APACHE_DOCUMENT_ROOT=/var/www/html/public \
    ROLE=api

# Apache: DocumentRoot ke public/, mod_rewrite (.htaccess Laravel),
# remoteip (IP asli pengguna dari Traefik), header HTTPS dari proxy.
RUN sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
 && sed -ri -e 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
 && a2enmod rewrite remoteip headers setenvif
COPY docker/apache-kosalla.conf /etc/apache2/conf-available/kosalla.conf
COPY docker/php-kosalla.ini /usr/local/etc/php/conf.d/zz-kosalla.ini
RUN a2enconf kosalla \
 && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"

WORKDIR /var/www/html
COPY --chown=www-data:www-data . .
COPY --from=vendor --chown=www-data:www-data /app/vendor ./vendor

# Kunci & cache lokal tidak boleh ikut image
RUN rm -f .env bootstrap/cache/*.php \
 && mkdir -p storage/app/public storage/app/private storage/framework/cache/data \
             storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
 && php artisan package:discover --ansi \
 && chown -R www-data:www-data storage bootstrap/cache

COPY docker/entrypoint.sh /usr/local/bin/kosalla-entrypoint
RUN chmod +x /usr/local/bin/kosalla-entrypoint

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD test "$ROLE" != "api" || curl -fsS http://localhost/up >/dev/null || exit 1

ENTRYPOINT ["kosalla-entrypoint"]

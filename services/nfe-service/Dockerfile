# ============================================================================
# nfe-service · Smoke House PDV (NFC-e modelo 65, sped-nfe)
# Roda só na rede interna do Docker da VPS, SEM porta publicada. Quem fala com ele é a Edge
# Function (supabase/functions/fiscal-*), com o token NFE_SERVICE_TOKEN.
#
#   docker build -t smokehouse/nfe-service services/nfe-service          # imagem
#   docker build --target teste services/nfe-service                     # roda o PHPUnit no build
#
# Nada de segredo na imagem: token, chave do cofre e certificados chegam por variável ou secret.
# ============================================================================
FROM php:8.3-cli-alpine AS base

# soap = webservices SEFAZ · gd = DANFE (sped-da) · bcmath = conta exata e dígitos verificadores.
# sodium, openssl, dom, mbstring e zlib já vêm na imagem oficial.
RUN apk add --no-cache libxml2 freetype libjpeg-turbo libpng icu-libs \
 && apk add --no-cache --virtual .deps libxml2-dev freetype-dev libjpeg-turbo-dev libpng-dev icu-dev \
 && docker-php-ext-configure gd --with-freetype --with-jpeg \
 && docker-php-ext-install -j"$(nproc)" soap gd bcmath \
 && apk del .deps

# Certificado A1 (.pfx) usa PKCS#12 com RC2/3DES: o OpenSSL 3 precisa do provider legacy.
RUN printf '\n[openssl_init]\nproviders = provider_sect\n\n[provider_sect]\ndefault = default_sect\nlegacy = legacy_sect\n\n[default_sect]\nactivate = 1\n\n[legacy_sect]\nactivate = 1\n' \
  >> /etc/ssl/openssl.cnf

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app

# composer.lock: gere no primeiro build e versione (rebuild reprodutível; foi assim que o
# erp-system quebrou quando a sped-nfe pulou de 5.1 para 5.2). O sped-nfe está preso num commit
# (PL_010h + gTribSN ainda não saíram em tag); troque pela 5.2.12 quando ela for publicada.
COPY composer.json composer.lock* ./

# ---------------------------------------------------------------------------- testes
FROM base AS teste
RUN composer install --no-interaction --no-progress
COPY src/ ./src/
COPY public/ ./public/
COPY tests/ ./tests/
COPY phpunit.xml.dist ./
# Sintaxe de todo o PHP antes dos testes: o PHP não roda fora do contêiner, então é aqui que um erro de digitação aparece primeiro.
RUN find src public tests -name '*.php' -print0 | xargs -0 -n1 php -l
RUN vendor/bin/phpunit

# ---------------------------------------------------------------------------- imagem final
FROM base AS final
RUN composer install --no-dev -o --no-interaction --no-progress && rm /usr/bin/composer
COPY src/ ./src/
COPY public/ ./public/

# Sem root. /tmp em tmpfs no compose: a sped-common grava o PEM do certificado ali durante a
# chamada SOAP e apaga em seguida.
RUN addgroup -S nfe && adduser -S -G nfe -H nfe
USER nfe

ENV TZ=America/Recife \
    PHP_CLI_SERVER_WORKERS=4 \
    NFE_TRANSMISSAO=desligada
EXPOSE 8100

HEALTHCHECK --interval=60s --timeout=10s CMD php -r 'exit(strpos((string)@file_get_contents("http://127.0.0.1:8100/healthz"), "\"ok\"")===false?1:0);'

# PHP_CLI_SERVER_WORKERS: dois terminais emitindo juntos não fazem fila atrás de uma chamada SEFAZ.
CMD ["php", "-S", "0.0.0.0:8100", "-t", "public", "public/index.php"]

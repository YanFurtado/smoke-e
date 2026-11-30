#!/bin/sh
# Valida os XML de referência (tests/fixtures/nfce-*.xml) contra o XSD do PL_010h com xmllint.
# Não precisa de PHP. Uso:
#   scripts/validar-fixtures.sh [pasta-do-PL_010h]
# Padrão: vendor/nfephp-org/sped-nfe/schemes/PL_010h (depois do composer install) ou a pasta
# baixada do Portal da NF-e (pacote PL_010h v1.03, pasta NFe).
#
# Opcional: CALC_URL=http://calculadora-rtc:8080/api scripts/validar-fixtures.sh
#   também manda o XML de 2026 para /calculadora/xml/validate?tipo=nfce&subtipo=nota.
#   Use a calculadora da rede interna (versão fixa). O validador dela segue a NT v1.36 e ainda não
#   conhece cAtivSN nem gTribSN: por isso só o XML de 2026 vai para ela.
set -eu
cd "$(dirname "$0")/.."
XSD_DIR="${1:-vendor/nfephp-org/sped-nfe/schemes/PL_010h}"
for f in tests/fixtures/nfce-*.xml; do
  xmllint --noout --schema "$XSD_DIR/nfe_v4.00.xsd" "$f"
done
if [ -n "${CALC_URL:-}" ]; then
  printf 'calculadora (nfce-regular-2026.xml): '
  curl -sS -m 30 -H 'Content-Type: application/xml' --data-binary @tests/fixtures/nfce-regular-2026.xml \
    "$CALC_URL/calculadora/xml/validate?tipo=nfce&subtipo=nota"
  echo
fi

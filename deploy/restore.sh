#!/usr/bin/env bash
# Restaura (o comprueba) una copia de seguridad de la base de datos de ColegasCo.
#
#   deploy/restore.sh --test [archivo.sql.gz]   restaura en una base temporal y comprueba que hay datos (no toca la real)
#   deploy/restore.sh        [archivo.sql.gz]   SUSTITUYE la base real por la copia (pide confirmación; para y arranca la API)
#
# Sin archivo usa la copia diaria más reciente de BACKUP_DIR (por defecto ~/backups).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
DC="${DC:-docker compose -f $ROOT/deploy/docker-compose.prod.yml --env-file $ENV_FILE}"
# Comando psql contra el servidor de Postgres (se puede sustituir, p. ej. en pruebas). Recibe la base con -d.
PSQL="${PSQL:-$DC exec -T db psql -U colegasco -v ON_ERROR_STOP=1}"
DB="${DB_NAME:-colegasco}"
TEST=0
[ "${1:-}" = "--test" ] && { TEST=1; shift; }
FILE="${1:-$(ls -1t "$BACKUP_DIR"/daily/db-*.sql.gz 2>/dev/null | head -1 || true)}"
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "No encuentro ninguna copia. Indica el archivo: deploy/restore.sh [--test] archivo.sql.gz"; exit 1; }
gzip -t "$FILE" || { echo "El archivo $FILE está dañado."; exit 1; }
echo "Copia: $FILE"

load() { zcat "$FILE" | eval "$PSQL -d $1 -q" > /dev/null; }

if [ "$TEST" = 1 ]; then
  T="${DB}_restore_test"
  eval "$PSQL -d postgres -c 'DROP DATABASE IF EXISTS $T'" > /dev/null
  eval "$PSQL -d postgres -c 'CREATE DATABASE $T'" > /dev/null
  trap 'eval "$PSQL -d postgres -c \"DROP DATABASE IF EXISTS $T\"" > /dev/null' EXIT
  load "$T"
  echo "Contenido restaurado en la base temporal:"
  eval "$PSQL -d $T -At -F ' ' -c \"SELECT 'usuarios', count(*) FROM users UNION ALL SELECT 'grupos', count(*) FROM groups UNION ALL SELECT 'miembros', count(*) FROM memberships UNION ALL SELECT 'gastos', count(*) FROM expenses UNION ALL SELECT 'items de listas', count(*) FROM items UNION ALL SELECT 'documentos de viajes', count(*) FROM trip_docs\"" | sed 's/^/  /'
  echo "OK: la copia se puede restaurar."
  exit 0
fi

echo
echo "ATENCIÓN: esto BORRA la base de datos actual y la sustituye por esta copia."
read -r -p "Escribe SI para continuar: " ok
[ "$ok" = "SI" ] || { echo "Cancelado."; exit 1; }

$DC stop api
eval "$PSQL -d postgres -c 'DROP DATABASE IF EXISTS $DB'" > /dev/null
eval "$PSQL -d postgres -c 'CREATE DATABASE $DB'" > /dev/null
load "$DB"
$DC start api
echo "Restaurada. Comprueba: curl -s https://TU_DOMINIO/api/health"

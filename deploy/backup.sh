#!/usr/bin/env bash
# Copia de seguridad de la base de datos de ColegasCo (sin cifrar).
#
#   deploy/backup.sh            hace lo que toque: copia del día (si no existe), copia semanal, poda y envío
#   deploy/backup.sh --status   resumen del estado de las copias
#
# Pensado para ejecutarse cada hora por cron: la copia del día se crea una sola vez, SIEMPRE se guarda en
# local (en el VPS) y se envía por SSH a otra máquina cuando esta responde. Si no está encendida, no pasa nada:
# se reintenta en la siguiente ejecución y se envía todo lo pendiente.
#
# Configuración (variables de entorno o líneas BACKUP_* en el .env del proyecto):
#   BACKUP_DIR        dónde guardar en el VPS            (por defecto ~/backups)
#   BACKUP_REMOTE     usuario@maquina:/ruta/de/destino   (vacío = solo copias locales)
#   BACKUP_SSH_KEY    clave privada SSH para el envío    (opcional)
#   BACKUP_SSH_PORT   puerto SSH                         (opcional, por defecto 22)
# Retención: 7 copias diarias + 7 semanales, en local y en la máquina remota.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
KEEP_DAILY=7
KEEP_WEEKLY=7

# Lee una variable del .env (sin ejecutarlo)
cfg() { [ -f "$ENV_FILE" ] && grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true; }
BACKUP_DIR="${BACKUP_DIR:-$(cfg BACKUP_DIR)}"; BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
BACKUP_REMOTE="${BACKUP_REMOTE:-$(cfg BACKUP_REMOTE)}"
BACKUP_SSH_KEY="${BACKUP_SSH_KEY:-$(cfg BACKUP_SSH_KEY)}"
BACKUP_SSH_PORT="${BACKUP_SSH_PORT:-$(cfg BACKUP_SSH_PORT)}"
# Comando que escribe el volcado SQL por stdout (se puede sustituir, p. ej. en pruebas)
DUMP_CMD="${DUMP_CMD:-docker compose -f $ROOT/deploy/docker-compose.prod.yml --env-file $ENV_FILE exec -T db pg_dump -U colegasco colegasco}"

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"
LOG="$BACKUP_DIR/backup.log"
log() {
  printf '%s %s\n' "$(date '+%F %T')" "$*" | tee -a "$LOG"
  [ "$(wc -l < "$LOG")" -gt 2000 ] && { tail -n 1000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"; } || true
}

newest() { ls -1t "$1" 2>/dev/null | head -1 || true; }
prune() { # prune DIR KEEP -> deja solo los KEEP más recientes
  (cd "$1" && ls -1t | tail -n +"$(($2 + 1))" | xargs -r rm -f --)
}

if [ "${1:-}" = "--status" ]; then
  echo "Carpeta de copias: $BACKUP_DIR"
  echo "Última diaria:     $(newest "$BACKUP_DIR/daily" || true)   ($(ls "$BACKUP_DIR/daily" | wc -l) guardadas, máx. $KEEP_DAILY)"
  echo "Última semanal:    $(newest "$BACKUP_DIR/weekly" || true)   ($(ls "$BACKUP_DIR/weekly" | wc -l) guardadas, máx. $KEEP_WEEKLY)"
  if [ -z "$BACKUP_REMOTE" ]; then echo "Envío remoto:      no configurado (solo copias locales)"; else
    if [ -f "$BACKUP_DIR/.last-sync-ok" ]; then
      echo "Último envío OK:   $(date -r "$BACKUP_DIR/.last-sync-ok" '+%F %T') → $BACKUP_REMOTE"
      echo "Pendientes de enviar: $(find "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" -type f -newer "$BACKUP_DIR/.last-sync-ok" | wc -l)"
    else echo "Último envío OK:   nunca → $BACKUP_REMOTE"; fi
  fi
  exit 0
fi

# Una sola ejecución a la vez
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || { echo "Ya hay otra copia en curso."; exit 0; }

# ---------- 1. Copia del día ----------
TODAY="$(date +%F)"
DAILY="$BACKUP_DIR/daily/db-$TODAY.sql.gz"
if [ ! -f "$DAILY" ]; then
  TMP="$DAILY.partial"
  trap 'rm -f "$TMP"' EXIT
  if eval "$DUMP_CMD" | gzip > "$TMP" && gzip -t "$TMP" && zcat "$TMP" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then
    mv "$TMP" "$DAILY"
    log "Copia creada: $(basename "$DAILY") ($(du -h "$DAILY" | cut -f1))"
  else
    rm -f "$TMP"
    log "ERROR: no se pudo crear la copia de la base de datos"
    exit 1
  fi
  trap - EXIT
fi

# ---------- 2. Copia semanal (si la última tiene 7 días o más) ----------
LAST_WEEKLY="$(newest "$BACKUP_DIR/weekly")"
if [ -z "$LAST_WEEKLY" ] || [ -n "$(find "$BACKUP_DIR/weekly/$LAST_WEEKLY" -mtime +6 2>/dev/null)" ]; then
  cp -p "$DAILY" "$BACKUP_DIR/weekly/db-$TODAY.sql.gz"
  log "Copia semanal: db-$TODAY.sql.gz"
fi

# ---------- 3. Poda local ----------
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"

# ---------- 4. Copia del .env (contiene SECRETS_KEY: sin ella las claves de IA guardadas no se pueden descifrar) ----------
if [ -f "$ENV_FILE" ]; then
  cp "$ENV_FILE" "$BACKUP_DIR/env.backup"; chmod 600 "$BACKUP_DIR/env.backup"
fi

# ---------- 5. Envío a la otra máquina (si está encendida) ----------
[ -z "$BACKUP_REMOTE" ] && exit 0
HOST="${BACKUP_REMOTE%%:*}"
RPATH="${BACKUP_REMOTE#*:}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new)
[ -n "$BACKUP_SSH_KEY" ] && SSH+=(-i "$BACKUP_SSH_KEY")
[ -n "$BACKUP_SSH_PORT" ] && SSH+=(-p "$BACKUP_SSH_PORT")
STATE="$BACKUP_DIR/.remote-state"

if ! "${SSH[@]}" "$HOST" "mkdir -p '$RPATH/daily' '$RPATH/weekly'" 2>/dev/null; then
  # solo se avisa al cambiar de estado, para no llenar el log cada hora
  [ "$(cat "$STATE" 2>/dev/null)" = "down" ] || log "La máquina remota no responde; las copias quedan en local y se enviarán cuando esté disponible"
  echo down > "$STATE"
  exit 0
fi

if rsync -a -e "${SSH[*]}" "$BACKUP_DIR/daily/" "$HOST:$RPATH/daily/" \
   && rsync -a -e "${SSH[*]}" "$BACKUP_DIR/weekly/" "$HOST:$RPATH/weekly/" \
   && { [ ! -f "$BACKUP_DIR/env.backup" ] || rsync -a -e "${SSH[*]}" "$BACKUP_DIR/env.backup" "$HOST:$RPATH/env.backup"; }; then
  # misma retención en la máquina remota
  "${SSH[@]}" "$HOST" "cd '$RPATH/daily' && ls -1t | tail -n +$((KEEP_DAILY + 1)) | xargs -r rm -f -- ; cd '$RPATH/weekly' && ls -1t | tail -n +$((KEEP_WEEKLY + 1)) | xargs -r rm -f --"
  if [ "$(cat "$STATE" 2>/dev/null)" != "up" ] || [ -n "$(find "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" -type f -newer "$BACKUP_DIR/.last-sync-ok" 2>/dev/null | head -1)" ]; then
    log "Copias enviadas a $BACKUP_REMOTE"
  fi
  echo up > "$STATE"
  touch "$BACKUP_DIR/.last-sync-ok"
else
  log "ERROR: falló el envío a $BACKUP_REMOTE (se reintentará)"
  exit 1
fi

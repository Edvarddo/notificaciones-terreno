#!/usr/bin/env bash
# Explicit, read-only backup of the application's public schema. Never a restore.
# Password prompted by libpq and not stored by this script. Use a session-mode pooler or direct connection from Dashboard.
set -euo pipefail
umask 077
BIN="${PG17_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
REF=xshskpzrkiieyfowalxz
: "${PGHOST:?Define PGHOST with the exact host from Dashboard Connect}"
: "${PGUSER:?Define PGUSER with the exact user from Dashboard Connect}"
if [[ "$PGHOST" == "db.$REF.supabase.co" && "$PGUSER" == "postgres" ]]; then :
elif [[ "$PGHOST" =~ ^aws-[0-9]+-us-east-1\.pooler\.supabase\.com$ && "$PGUSER" == "postgres.$REF" ]]; then :
else echo "Destino no autorizado por este script" >&2; exit 2; fi
[[ "${PGPORT:-5432}" == 5432 ]] || { echo "Usar conexión directa o pooler de sesión (5432)" >&2; exit 2; }
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGPASSWORD
export PGPORT=5432 PGDATABASE=postgres PGSSLMODE=require PGCONNECT_TIMEOUT=10 PGOPTIONS='-c default_transaction_read_only=on'
DIR="$HOME/Projects/notificaciones-terreno-backup-seguridad-20261207/datos"
mkdir -p "$DIR"; chmod 700 "$DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$DIR/public-$STAMP.dump"
TMP="$(mktemp "$DIR/.dump.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
echo "Respaldo de lectura de esquema public en $REF; ingresa contraseña de BD en el prompt de PostgreSQL, no en el chat."
"$BIN/pg_dump" --password --format=custom --schema=public --lock-wait-timeout=5s --file="$TMP"
"$BIN/pg_restore" --list "$TMP" > "$OUT.manifest"
for tbl in users notificaciones_terreno cargas_terreno auditoria_acciones daily_access_codes; do
 grep -q "TABLE DATA public $tbl " "$OUT.manifest" || { echo "Falta tabla $tbl" >&2; exit 3; }
done
mv "$TMP" "$OUT"
chmod 600 "$OUT" "$OUT.manifest"
shasum -a 256 "$OUT" > "$OUT.sha256"
echo "Respaldo privado generado: $OUT"
echo "Validación de catálogo completada. Aún debe restaurarse en una instancia aislada."

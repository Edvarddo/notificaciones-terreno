#!/usr/bin/env bash
# Execute only from the authorized graphical Terminal on the Mac mini.
# Configure the SAME fresh server secret on the two production services.
# Does not activate release, deploy, revoke privileges, or turn on strict ingress.
set -euo pipefail
umask 077
export CLOUDFLARE_ACCOUNT_ID=7d1474af7135ca6c28b6c1fd4d24f371
REF=xshskpzrkiieyfowalxz
PROJECT=notificaciones-terreno
dir="$HOME/Projects/notificaciones-terreno-backup-seguridad-20261207"
mkdir -p "$dir"
p="$dir/.ingress-production.env"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
# Abort if CLI session unavailable, or if the Pages project is not the intended inactive release.
cf auth whoami | python3 -c 'import sys,json; assert json.load(sys.stdin).get("authenticated") is True'
cf pages get "$PROJECT" | python3 -c 'import json,sys; p=json.load(sys.stdin); p=p.get("result",p); assert p["name"]=="notificaciones-terreno" and p["production_branch"]=="main"; assert not p.get("canonical_deployment"); assert p["source"]["config"]["production_deployments_enabled"] is False; assert "exit 1" in p["build_config"]["build_command"]; e=p["deployment_configs"]["production"]["env_vars"]; assert e["TERRENO_RELEASE_APPROVED"]["value"]=="false" and e["TERRENO_TRUSTED_INGRESS"]["value"]=="false" and e["VITE_SUPABASE_URL"]["value"]=="https://xshskpzrkiieyfowalxz.supabase.co"'
python3 - "$p" "$tmp" <<'PY'
import json, os, pathlib, re, secrets, sys
p=pathlib.Path(sys.argv[1])
if not p.exists():
 fd=os.open(p,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
 with os.fdopen(fd,'w') as f:f.write('TERRENO_INGRESS_SECRET='+secrets.token_hex(32)+'\n')
assert p.is_file() and not p.is_symlink() and p.stat().st_mode&0o077==0
value=p.read_text().strip().removeprefix('TERRENO_INGRESS_SECRET=')
assert re.fullmatch('[a-f0-9]{64}',value)
with open(sys.argv[2],'w') as f:json.dump({'TERRENO_INGRESS_SECRET':{'type':'secret_text','value':value}},f)
PY
cf pages edit "$PROJECT" --deployment-configs-production-env-vars "@$tmp" >/dev/null
supabase secrets set --remote="$REF" --env-file "$p" --yes >/dev/null
echo "Secreto productivo configurado en ambos servicios. No se activó el ingreso ni se desplegó."

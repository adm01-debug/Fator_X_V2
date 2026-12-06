#!/bin/bash
# ═══════════════════════════════════════════════════════════
# Nexus — Deploy All Edge Functions to Supabase
# Usage: SUPABASE_ACCESS_TOKEN=sbp_xxx bash scripts/deploy-edge-functions.sh
# ═══════════════════════════════════════════════════════════
set -euo pipefail

PROJECT_ID="qdlnzopxrlsoljcrcmzv"

echo "🔗 Linking project $PROJECT_ID..."
npx supabase link --project-ref "$PROJECT_ID"

echo ""
echo "⚡ Deploying all Edge Functions..."
DEPLOYED=0
FAILED=0

for fn_dir in supabase/functions/*/; do
  fn=$(basename "$fn_dir")
  [ "$fn" = "_shared" ] && continue

  echo -n "  → $fn ... "
  # verify_jwt por edge, lido do manifesto (fonte de verdade). Antes o script
  # passava --no-verify-jwt para TODAS: qualquer edge publicada aqui ficava
  # alcancavel sem JWT, inclusive as que so validam dentro do codigo.
  #
  # Etapa 032 do docs/qa/04-PLANO.md: a flag sai SEMPRE explicita. O default do
  # CLI e `verify_jwt = true`; antes, uma edge fora do manifesto subia com esse
  # default e, se chamasse por pg_net, passava a levar 401 sem ninguem notar --
  # foi o que aconteceu com `cron-executor` em 02/12. Edge sem entrada no
  # manifesto agora derruba o deploy em vez de subir com modo adivinhado.
  JWT_MODE=$(node -e '
    const m = require("./supabase/deployment-manifest.json");
    const list = m.edges || m.functions || [];
    const e = list.find((x) => x.name === process.argv[1]);
    if (!e) { console.error(process.argv[1] + ": sem entrada em supabase/deployment-manifest.json"); process.exit(3); }
    process.stdout.write(e.verify_jwt === true ? "true" : "false");
  ' "$fn") || { echo "❌ sem modo de verify_jwt no manifesto"; FAILED=$((FAILED + 1)); continue; }

  if [ "$JWT_MODE" = "false" ]; then
    JWT_FLAG="--no-verify-jwt"
  else
    JWT_FLAG=""
  fi

  if npx --yes supabase functions deploy "$fn" $JWT_FLAG --yes 2>&1; then
    echo "✅"
    DEPLOYED=$((DEPLOYED + 1))
  else
    echo "❌"
    FAILED=$((FAILED + 1))
  fi
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "✅ Deployed: $DEPLOYED | ❌ Failed: $FAILED"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [ "$FAILED" -gt 0 ]; then
  exit 1
fi

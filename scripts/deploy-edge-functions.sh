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
  JWT_FLAG="--no-verify-jwt"
  if [ -f supabase/deployment-manifest.json ]; then
    if node -e '
      const m = require("./supabase/deployment-manifest.json");
      const list = m.edges || m.functions || [];
      const e = list.find((x) => x.name === process.argv[1]);
      process.exit(e && e.verify_jwt === true ? 0 : 1);
    ' "$fn"; then
      JWT_FLAG=""
    fi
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

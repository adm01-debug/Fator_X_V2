#!/bin/bash
# ═══════════════════════════════════════════════════════════
# Nexus — Configure Edge Function Secrets
# Usage: SUPABASE_ACCESS_TOKEN=sbp_xxx bash scripts/set-secrets.sh
# ═══════════════════════════════════════════════════════════
set -euo pipefail

PROJECT_ID="qdlnzopxrlsoljcrcmzv"

echo "🔗 Linking project $PROJECT_ID..."
npx supabase link --project-ref "$PROJECT_ID"

# Os valores vão por arquivo (0600, apagado na saída): como argumento apareciam em `ps`.
umask 077
ENV_FILE=$(mktemp)
trap 'rm -f "$ENV_FILE"' EXIT

# Envia só as variáveis definidas. Uma vazia ia junto e apagava o valor que já estava no projeto.
enviar() {
  : > "$ENV_FILE"
  local nome valor
  for nome in "$@"; do
    valor="${!nome:-}"
    if [ -z "$valor" ]; then
      echo "  ⏭ $nome não definida: valor atual mantido"
      continue
    fi
    case "$valor" in
      *$'\n'*) echo "  ❌ $nome tem quebra de linha" >&2; return 1 ;;
      *\'*) valor=$(printf '%s' "$valor" | sed 's/[\\"$`]/\\&/g'); printf '%s="%s"\n' "$nome" "$valor" >> "$ENV_FILE" ;;
      *) printf "%s='%s'\n" "$nome" "$valor" >> "$ENV_FILE" ;;
    esac
  done
  npx supabase secrets set --env-file "$ENV_FILE"
}

echo ""
echo "🔑 Setting Edge Function secrets..."

# WhatsApp (Evolution API)
if [ -n "${WHATSAPP_API_URL:-}" ]; then
  enviar WHATSAPP_API_URL WHATSAPP_API_KEY WHATSAPP_INSTANCE
  echo "  ✅ WhatsApp secrets set"
else
  echo "  ⏭ WhatsApp (set WHATSAPP_API_URL to configure)"
fi

# Slack
if [ -n "${SLACK_BOT_TOKEN:-}" ]; then
  enviar SLACK_BOT_TOKEN
  echo "  ✅ Slack secret set"
else
  echo "  ⏭ Slack (set SLACK_BOT_TOKEN to configure)"
fi

# OpenClaw
if [ -n "${OPENCLAW_URL:-}" ]; then
  enviar OPENCLAW_URL OPENCLAW_API_TOKEN
  echo "  ✅ OpenClaw secrets set"
else
  echo "  ⏭ OpenClaw (set OPENCLAW_URL to configure)"
fi

echo ""
echo "✅ Secrets configuration complete!"

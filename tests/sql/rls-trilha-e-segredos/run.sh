#!/usr/bin/env bash
# Trilha de auditoria e segredos por workspace num Postgres DESCARTÁVEL (nunca produção).
# Uso: tests/sql/rls-trilha-e-segredos/run.sh <dir dos binários do Postgres> <pasta de trabalho nova>
#   ex.: run.sh /usr/lib/postgresql/17/bin ~/projetos/_tmp/claude/rls-trilha/run1
# Sobe um cluster próprio (initdb na pasta dada, só socket Unix), aplica a fixture e as migrations reais
# da trilha, liga o gatilho nas tabelas auditadas, roda os casos e compara com expected.txt.
set -euo pipefail
PG_BIN=${1:?informe o diretório dos binários do Postgres}
WORK=${2:?informe uma pasta de trabalho nova}
PORT=${PORT:-55434}
HERE=$(cd "$(dirname "$0")" && pwd)
MIG=$(cd "$HERE/../../../supabase/migrations" && pwd)
unset PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGOPTIONS DATABASE_URL SUPABASE_DB_URL
[ -e "$WORK" ] && { echo "pasta de trabalho já existe: $WORK" >&2; exit 2; }
mkdir -p "$WORK"
"$PG_BIN/initdb" -D "$WORK/data" -A trust -U postgres --no-sync -E UTF8 --locale=C >"$WORK/initdb.log"
"$PG_BIN/pg_ctl" -D "$WORK/data" -w -l "$WORK/server.log" \
  -o "-c listen_addresses='' -k $WORK -p $PORT -c fsync=off" start >/dev/null
trap '"$PG_BIN/pg_ctl" -D "$WORK/data" -m fast stop >/dev/null' EXIT
psql() { "$PG_BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
# A definição que vale é a da ÚLTIMA migration que cria a função: uma migration nova que a quebre reprova.
funcao() {
  local nome=$1 arquivo
  arquivo=$(grep -lE "CREATE OR REPLACE FUNCTION (public\.)?$nome\(" "$MIG"/*.sql | sort | tail -1)
  [ -n "$arquivo" ] || { echo "nenhuma migration define $nome" >&2; return 1; }
  echo "$nome: $(basename "$arquivo")" >&2
  # Da linha do CREATE até o fechamento do corpo ($$; ou $function$;).
  awk -v n="$nome" '$0 ~ "^CREATE OR REPLACE FUNCTION (public\\.)?" n "\\(" {d=1} d {print} d && /^\$[a-z_]*\$;?[[:space:]]*$/ {if ($0 !~ /;/) print ";"; exit}' "$arquivo"
}
psql -f "$HERE/fixture.sql" >/dev/null
{ funcao log_audit_entry; funcao audit_trigger_fn; } >"$WORK/funcoes.sql"
psql -f "$WORK/funcoes.sql" >/dev/null
# Privilégios como em produção (proacl medido em 27/12/2026): authenticated e service_role, sem anon.
psql >/dev/null <<'SQL'
REVOKE EXECUTE ON FUNCTION public.log_audit_entry(text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_audit_entry(text, text, uuid, jsonb) TO authenticated, service_role;
CREATE TRIGGER trg_audit_agents AFTER INSERT OR UPDATE OR DELETE ON public.agents
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger_fn();
CREATE TRIGGER trg_audit_workspace_secrets AFTER INSERT OR UPDATE OR DELETE ON public.workspace_secrets
  FOR EACH ROW EXECUTE FUNCTION public.audit_trigger_fn();
SQL
psql -A -F ' | ' -P footer=off -f "$HERE/cases.sql" >"$WORK/saida.txt"
diff -u "$HERE/expected.txt" "$WORK/saida.txt" && echo "OK: 13 casos iguais ao esperado"

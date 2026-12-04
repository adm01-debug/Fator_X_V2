#!/usr/bin/env node
// Etapa 094: tests/rls/setup.ts cria usuarios @rls-tests.invalid e apaga no fim com
// .catch(() => undefined) — se a limpeza falhar, eles acumulam em auth.users de producao.
// Este script mede a contagem (por pagina, sem baixar a lista inteira) e avisa quando ha
// residuo. Nao falha o job: e sinal de limpeza, nao de isolamento entre clientes.
const BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
// Teto do GoTrue: per_page=1000 devolve HTTP 500; 200 e aceito.
const PER_PAGE = 200;

if (!BASE || !KEY) {
  console.log('::warning::SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes — contagem nao medida.');
  process.exit(0);
}

const contas = async () => {
  let page = 1;
  let total = 0;
  for (;;) {
    const url = `${BASE.replace(/\/$/u, '')}/auth/v1/admin/users?page=${page}&per_page=${PER_PAGE}`;
    const res = await fetch(url, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
    const { users = [] } = await res.json();
    total += users.filter((u) => String(u.email ?? '').endsWith('@rls-tests.invalid')).length;
    if (users.length < PER_PAGE) return total;
    page += 1;
  }
};

try {
  const n = await contas();
  if (n === 0) {
    console.log('Usuarios @rls-tests.invalid residuais em auth.users: 0');
  } else {
    console.log(`::warning::${n} usuario(s) @rls-tests.invalid residuais em auth.users — a limpeza do teste falhou. Remova-os (auth.admin.deleteUser).`);
  }
} catch (erro) {
  console.log(`::warning::Nao foi possivel medir a contagem: ${erro instanceof Error ? erro.message : String(erro)}`);
}

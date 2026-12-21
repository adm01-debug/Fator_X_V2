# Patches soltos resgatados

Patches que outro agente deixou na raiz do repo, **preservados** aqui em vez de apagados
(regra do dono: nada de outro agente se perde; quarentena só para destravar).

## `ci-warm-up-deno-sem-lock.patch` (N14-04)

- **Autor:** Joaquim Ataides <ti@promobrindes.com.br>, 29/11/2026 06:25 -0300.
- **O que faz:** troca `deno cache "${alvos[@]}"` por `deno cache --no-lock "${alvos[@]}"`
  no passo de warm-up do Deno no `.github/workflows/ci.yml`, porque o `deno.lock`
  versionado congelou hash de `.mjs` do esm.sh e o run morria com "Integrity check failed".
- **Estado em 15/12/2026 (verificado byte a byte):** **NÃO APLICÁVEL / OBSOLETO**.
  - `git apply --check` falha: o bloco `if deno cache "${alvos[@]}"` não existe no arquivo.
  - `git log --all -S "alvos" -- .github/workflows/ci.yml` → vazio, nenhum commit jamais
    teve esse bloco; os blobs citados no patch (`710934e3`, `e65227ec`) não existem no
    repositório (`git cat-file -t` → "Not a valid object name").
  - O `ci.yml` atual não tem job de warm-up do Deno. O único uso de Deno é
    `edge-contracts` (linha ~303), que roda `deno test --no-check` sem cache prévio.
  - Logo: o patch foi gerado contra uma cópia local **não commitada** do workflow
    (trabalho de outro agente que nunca chegou ao repo) ou contra outro repositório.
- **Decisão:** preservado como evidência e em quarentena fora da raiz (não polui o repo).
  A intenção técnica (desacoplar o warm-up do `deno.lock`) segue registrada aqui caso
  algum dia o warm-up volte.

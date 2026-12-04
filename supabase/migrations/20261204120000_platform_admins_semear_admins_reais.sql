-- Etapa 077 do `docs/qa/04-PLANO.md` — passo 5 ("quem é platform admin é decisão
-- do dono, não sua"): a migration não chuta UUID, ela **semeia a partir do dado
-- real**. Foi entregue com `platform_admins` vazia, e sem nenhuma linha
-- `is_platform_admin` devolve `false` para todos — o que faz a `skill-harvester`
-- responder 403 inclusive para o dono (fail-closed correto, mas travado).
--
-- Regra do semeio: quem é `owner` de um workspace é administrador real do
-- sistema — é a mesma fonte que a sobrecarga de 2 argumentos de
-- `is_workspace_admin` já usa (`workspaces.owner_id`). Nada de lista de UUID
-- escrita à mão: se outro admin legítimo existir, ele entra por ser owner.
--
-- Idempotente (`ON CONFLICT DO NOTHING`): rodar duas vezes não duplica.
INSERT INTO public.platform_admins (user_id)
SELECT DISTINCT w.owner_id
FROM public.workspaces AS w
JOIN auth.users AS u ON u.id = w.owner_id
WHERE w.owner_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;
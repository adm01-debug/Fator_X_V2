/**
 * SegundoFatorDosAdministradores — painel do administrador sobre o segundo fator da equipe.
 *
 * O TwoFactorSetup resolve a conta de quem está logado; este painel responde a outra pergunta, que
 * o administrador não conseguia fazer: **quem ainda está sem segundo fator**. Sem isso ninguém
 * consegue cobrar a ativação, e a etapa 2 de 20261230120000 (is_workspace_admin passa a exigir 2FA)
 * tranca acesso de quem não ativou.
 *
 * Só leitura: não liga, desliga nem reseta o segundo fator de ninguém. Reset é ato de suporte e
 * passaria por uma função de serviço, não por esta tela.
 */
import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useRBAC } from '@/hooks/useRBAC';
import { AlertTriangle, Loader2, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react';

interface Administrador {
  user_id: string;
  nome: string;
  email: string;
  temSegundoFator: boolean;
  verificadoEm: string | null;
}

interface LinhaMembro {
  user_id: string | null;
  name: string | null;
  email: string | null;
}

interface LinhaDoisFatores {
  user_id: string;
  enabled: boolean | null;
  last_verified_at: string | null;
}

export function SegundoFatorDosAdministradores() {
  const { isAdmin } = useRBAC();
  const [admins, setAdmins] = useState<Administrador[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const { data: papeis, error: erroPapeis } = await supabaseExternal
        .from('user_roles')
        .select('user_id')
        .eq('role_key', 'workspace_admin');
      if (erroPapeis) throw new Error(erroPapeis.message);

      const ids = [...new Set((papeis ?? []).map((p) => p.user_id).filter(Boolean))] as string[];
      if (ids.length === 0) {
        setAdmins([]);
        return;
      }

      const { data: membros, error: erroMembros } = await supabaseExternal
        .from('workspace_members_directory')
        .select('user_id, name, email')
        .in('user_id', ids);
      if (erroMembros) throw new Error(erroMembros.message);

      // get_my_2fa_status só devolve a própria linha; a policy de user_2fa é "cada um vê o seu".
      // Por isso a consulta é por administrador e a RLS decide: onde ela barra, a linha não vem e
      // o administrador aparece como "não confirmado", nunca como "sem segundo fator".
      const consultas = ids.map(async (id) => {
        const { data, error } = await supabase
          .from('user_2fa')
          .select('user_id, enabled, last_verified_at')
          .eq('user_id', id)
          .maybeSingle();
        if (error) return { id, linha: null as LinhaDoisFatores | null };
        return { id, linha: (data as LinhaDoisFatores | null) ?? null };
      });
      const resultados = await Promise.all(consultas);
      const porId = new Map(resultados.map((r) => [r.id, r.linha]));
      const diretorio = new Map(
        ((membros ?? []) as LinhaMembro[]).map((m) => [m.user_id, m]),
      );

      setAdmins(
        ids
          .map((id) => {
            const linha = porId.get(id) ?? null;
            const membro = diretorio.get(id);
            return {
              user_id: id,
              nome: membro?.name || membro?.email || id.slice(0, 8),
              email: membro?.email ?? '',
              temSegundoFator: Boolean(linha?.enabled && linha?.last_verified_at),
              verificadoEm: linha?.last_verified_at ?? null,
            };
          })
          .sort((a, b) => Number(a.temSegundoFator) - Number(b.temSegundoFator)),
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar a lista de administradores');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void carregar();
  }, [isAdmin, carregar]);

  if (!isAdmin) return null;

  const semSegundoFator = (admins ?? []).filter((a) => !a.temSegundoFator).length;

  return (
    <Card className="p-6 space-y-4" data-testid="segundo-fator-dos-administradores">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" />
          <h3 className="text-body-sm font-bold text-foreground">
            Segundo fator dos administradores
          </h3>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 text-meta"
          onClick={carregar}
          disabled={carregando}
          aria-label="Recarregar lista"
        >
          {carregando ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          Recarregar
        </Button>
      </div>

      {erro && (
        <p className="text-meta text-destructive flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> {erro}
        </p>
      )}

      {admins && admins.length > 0 && semSegundoFator > 0 && (
        <div className="bg-nexus-amber/10 border border-nexus-amber/30 rounded-lg p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-nexus-amber mt-0.5 shrink-0" />
          <p className="text-meta text-nexus-amber">
            {semSegundoFator} de {admins.length} administrador(es) ainda sem segundo fator ativo. A
            partir do prazo, o acesso de administrador passa a exigi-lo.
          </p>
        </div>
      )}

      {admins && admins.length === 0 && (
        <p className="text-meta text-muted-foreground">Nenhum administrador cadastrado.</p>
      )}

      {admins && admins.length > 0 && (
        <ul className="divide-y divide-border">
          {admins.map((a) => (
            <li key={a.user_id} className="py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-meta font-medium text-foreground truncate">{a.nome}</p>
                {a.email && a.email !== a.nome && (
                  <p className="text-meta text-muted-foreground truncate">{a.email}</p>
                )}
              </div>
              <Badge
                variant="outline"
                className={`text-meta gap-1 shrink-0 ${
                  a.temSegundoFator ? 'border-nexus-emerald text-nexus-emerald' : ''
                }`}
              >
                {a.temSegundoFator ? (
                  <>
                    <ShieldCheck className="w-3 h-3" /> Ativo
                  </>
                ) : (
                  <>
                    <ShieldOff className="w-3 h-3" /> Sem 2FA
                  </>
                )}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

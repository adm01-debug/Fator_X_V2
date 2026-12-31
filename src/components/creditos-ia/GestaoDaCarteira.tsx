/**
 * Gestores da carteira de IA e ajuste manual de saldo (/settings/creditos-ia).
 * Lê o mesmo painel da página (mesma chave de cache), sem consulta extra.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, TriangleAlert } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { creditosIAService, type PainelCreditos } from '@/services/creditosIAService';
import {
  ajustarSaldo,
  definirPapel,
  type GestaoDoPainel,
  type PapelDaCarteira,
} from '@/services/carteiraGestaoService';

const ROTULO: Record<PapelDaCarteira, string> = {
  gestor_ti: 'Gestor de TI (tudo)',
  gestor_venda: 'Gestor de venda (só a regra de venda)',
};

const MOTIVO_MINIMO = 3;
const fmt = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('pt-BR');

export function GestaoDaCarteira() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['creditos-ia-painel'],
    queryFn: () => creditosIAService.painelAdmin(),
    retry: false,
  });
  const painel = data as (PainelCreditos & GestaoDoPainel) | undefined;

  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<PapelDaCarteira>('gestor_ti');
  const [motivoPapel, setMotivoPapel] = useState('');
  const [carteira, setCarteira] = useState('');
  const [tokens, setTokens] = useState('');
  const [motivoAjuste, setMotivoAjuste] = useState('');
  const [referencia, setReferencia] = useState(() => crypto.randomUUID());

  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: ['creditos-ia-painel'] });
    void qc.invalidateQueries({ queryKey: ['creditos-ia-meus'] });
  };

  const papelMutation = useMutation({
    mutationFn: definirPapel,
    onSuccess: (r, v) => {
      if (!r.mudou) {
        toast.info(
          v.conceder ? 'Essa pessoa já tem esse papel.' : 'Esse papel já estava revogado.',
        );
      } else {
        toast.success(v.conceder ? 'Papel concedido' : 'Papel revogado');
      }
      setEmail('');
      setMotivoPapel('');
      recarregar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ajusteMutation = useMutation({
    mutationFn: ajustarSaldo,
    onSuccess: (r) => {
      const saldo = `Saldo atual: ${fmt(r.saldo_tokens)} tokens.`;
      if (r.ja_feito) toast.info(`Esse ajuste já estava lançado. ${saldo}`);
      else toast.success(`Ajuste de ${fmt(r.ajustado)} tokens lançado. ${saldo}`);
      setTokens('');
      setMotivoAjuste('');
      setReferencia(crypto.randomUUID());
      recarregar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!painel) return null;

  const ativos = (painel.papeis ?? []).filter((p) => !p.revogado_em);
  const temGestorTi = ativos.some((p) => p.papel === 'gestor_ti');
  const concede = painel.meus_papeis?.concede_papel === true;
  const souGestorTi = painel.meus_papeis?.gestor_ti === true;
  const colaboradores = painel.colaboradores ?? [];
  const quantidade = Number(tokens);
  const papelOk = email.includes('@') && motivoPapel.trim().length >= MOTIVO_MINIMO;
  const ajusteOk =
    carteira !== '' &&
    Number.isInteger(quantidade) &&
    quantidade !== 0 &&
    motivoAjuste.trim().length >= MOTIVO_MINIMO;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-title-sm">Gestores da carteira</CardTitle>
          <CardDescription>
            Só o gestor de TI aprova pedido, salva regra e ajusta saldo. Quem concede o papel é o
            administrador da plataforma.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!temGestorTi && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-body-sm text-warning"
            >
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Ninguém é gestor de TI ainda: até conceder o papel, aprovar pedidos, salvar regras e
              ajustar saldo são recusados para todos.
            </div>
          )}

          {ativos.map((p) => (
            <div
              key={`${p.email}-${p.papel}`}
              className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-b-0"
            >
              <div>
                <p className="text-body-sm">{p.email ?? 'sem e-mail'}</p>
                <p className="text-meta text-muted-foreground">{p.motivo}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{ROTULO[p.papel]}</Badge>
                {concede && p.email && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={papelMutation.isPending || motivoPapel.trim().length < MOTIVO_MINIMO}
                    title="Escreva o motivo no campo abaixo para revogar"
                    aria-label={`Revogar papel de ${p.email}`}
                    onClick={() =>
                      papelMutation.mutate({
                        email: p.email ?? '',
                        papel: p.papel,
                        conceder: false,
                        motivo: motivoPapel,
                      })
                    }
                  >
                    Revogar
                  </Button>
                )}
              </div>
            </div>
          ))}

          {concede && (
            <form
              className="grid gap-3 md:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (papelOk) {
                  papelMutation.mutate({ email, papel, conceder: true, motivo: motivoPapel });
                }
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="papel-email">E-mail do login</Label>
                <Input
                  id="papel-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="papel-tipo">Papel</Label>
                <Select value={papel} onValueChange={(v) => setPapel(v as PapelDaCarteira)}>
                  <SelectTrigger id="papel-tipo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(ROTULO) as PapelDaCarteira[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {ROTULO[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="papel-motivo">Motivo (vale para conceder e para revogar)</Label>
                <Input
                  id="papel-motivo"
                  value={motivoPapel}
                  onChange={(e) => setMotivoPapel(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                className="md:col-span-2 md:justify-self-end"
                disabled={!papelOk || papelMutation.isPending}
              >
                {papelMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Conceder papel
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {souGestorTi && (
        <Card>
          <CardHeader>
            <CardTitle className="text-title-sm">Ajustar saldo</CardTitle>
            <CardDescription>
              Número positivo soma, negativo retira (nunca além do saldo). Ninguém ajusta a própria
              carteira.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {colaboradores.length === 0 ? (
              <p className="py-6 text-center text-body-sm text-muted-foreground">
                Nenhum colaborador sincronizado ainda, não há saldo para ajustar.
              </p>
            ) : (
              <form
                className="grid gap-3 md:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (ajusteOk) {
                    ajusteMutation.mutate({
                      dpColaboradorId: carteira,
                      tokens: quantidade,
                      motivo: motivoAjuste,
                      referencia,
                    });
                  }
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="ajuste-carteira">Colaborador</Label>
                  <Select value={carteira} onValueChange={setCarteira}>
                    <SelectTrigger id="ajuste-carteira">
                      <SelectValue placeholder="Escolha" />
                    </SelectTrigger>
                    <SelectContent>
                      {colaboradores.map((c) => (
                        <SelectItem key={c.dp_colaborador_id} value={c.dp_colaborador_id}>
                          {c.email ?? c.dp_colaborador_id} · saldo {fmt(c.saldo)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ajuste-tokens">Tokens</Label>
                  <Input
                    id="ajuste-tokens"
                    type="number"
                    step={1}
                    value={tokens}
                    onChange={(e) => setTokens(e.target.value)}
                  />
                </div>
                <div className="space-y-1 md:col-span-2">
                  <Label htmlFor="ajuste-motivo">Motivo do ajuste</Label>
                  <Input
                    id="ajuste-motivo"
                    value={motivoAjuste}
                    onChange={(e) => setMotivoAjuste(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  className="md:col-span-2 md:justify-self-end"
                  disabled={!ajusteOk || ajusteMutation.isPending}
                >
                  {ajusteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Ajustar saldo
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

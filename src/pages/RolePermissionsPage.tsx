/**
 * Role Permissions Page — mostra exatamente quais permissões uma função possui,
 * agrupadas por módulo. Acessada via /rbac/roles/:roleKey
 *
 * Etapa D1-B05: a lista também é editável. Antes a tela só exibia e o catálogo
 * ficava travado; agora cada linha concede/retira pela função `set_role_permission`
 * do banco, que exige administrador e audita a mudança.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { fromTable } from '@/lib/supabaseExtended';
import {
  listPermissions,
  setRolePermission,
  type Permission,
  type Role,
} from '@/services/rbacService';
import { ArrowLeft, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { useRBAC } from '@/hooks/useRBAC';
import { toast } from 'sonner';

const CATEGORY_COLORS: Record<string, string> = {
  read: 'bg-nexus-cyan/15 text-nexus-cyan border-nexus-cyan/30',
  write: 'bg-primary/15 text-primary border-primary/30',
  execute: 'bg-nexus-emerald/15 text-nexus-emerald border-nexus-emerald/30',
  admin: 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30',
  destructive: 'bg-destructive/15 text-destructive border-destructive/30',
};

export default function RolePermissionsPage() {
  const { roleKey } = useParams<{ roleKey: string }>();
  const [role, setRole] = useState<Role | null>(null);
  const [allPerms, setAllPerms] = useState<Permission[]>([]);
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const { isAdmin } = useRBAC();
  // Só administrador pode gravar: espelha a checagem que a função do banco faz.
  const canEdit = isAdmin;

  useEffect(() => {
    if (!roleKey) return;
    (async () => {
      try {
        const [{ data: roleData }, perms] = await Promise.all([
          fromTable('roles').select('*').eq('key', roleKey).maybeSingle(),
          listPermissions(),
        ]);
        setRole(roleData as unknown as Role);
        setAllPerms(perms);

        if (roleData) {
          const roleId = (roleData as Record<string, unknown>).id as string;
          const { data: rps } = await fromTable('role_permissions')
            .select('permission_id')
            .eq('role_id', roleId);
          const permIds = new Set(
            ((rps ?? []) as Array<Record<string, unknown>>).map((rp) => String(rp.permission_id)),
          );
          setGranted(permIds);
        }
      } catch (e) {
        toast.error('Falha ao carregar dados', {
          description: e instanceof Error ? e.message : String(e),
        });
      } finally {
        setLoading(false);
      }
    })();
  }, [roleKey]);

  const reloadGranted = useCallback(async (roleId: string) => {
    const { data: rps } = await fromTable('role_permissions')
      .select('permission_id')
      .eq('role_id', roleId);
    setGranted(
      new Set(
        ((rps ?? []) as Array<Record<string, unknown>>).map((rp) => String(rp.permission_id)),
      ),
    );
  }, []);

  const toggle = useCallback(
    async (permission: Permission) => {
      if (!role) return;
      const next = !granted.has(permission.id);
      setSavingId(permission.id);
      // Otimista: a lista responde na hora e volta atrás se o banco recusar.
      setGranted((prev) => {
        const copy = new Set(prev);
        if (next) copy.add(permission.id);
        else copy.delete(permission.id);
        return copy;
      });
      try {
        await setRolePermission(role.id, permission.id, next);
        await reloadGranted(role.id);
        toast.success(next ? 'Permissão concedida' : 'Permissão retirada', {
          description: permission.key,
        });
      } catch (e) {
        await reloadGranted(role.id);
        toast.error('Falha ao gravar permissão', {
          description: e instanceof Error ? e.message : String(e),
        });
      } finally {
        setSavingId(null);
      }
    },
    [role, granted, reloadGranted],
  );

  const grouped = useMemo(
    () =>
      allPerms.reduce<Record<string, Permission[]>>((acc, p) => {
        if (!acc[p.module]) acc[p.module] = [];
        acc[p.module].push(p);
        return acc;
      }, {}),
    [allPerms],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!role) {
    return (
      <div className="p-10 text-center">
        <p className="text-body-sm text-muted-foreground">Função não encontrada.</p>
        <Link to="/rbac/roles">
          <Button variant="outline" className="mt-4 gap-2">
            <ArrowLeft className="w-3 h-3" /> Voltar
          </Button>
        </Link>
      </div>
    );
  }

  const grantedCount = allPerms.filter((p) => granted.has(p.id)).length;

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <Link
        to="/rbac/roles"
        className="inline-flex items-center gap-1 text-meta text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="w-3 h-3" /> Voltar para funções
      </Link>

      <PageHeader title={role.name} description={role.description ?? 'Permissões desta função'} />

      <Card className="p-5 flex items-center justify-between">
        <div>
          <p className="text-meta text-muted-foreground">Total de permissões concedidas</p>
          <p className="text-2xl font-bold text-foreground">
            {grantedCount}{' '}
            <span className="text-body-sm text-muted-foreground font-normal">
              / {allPerms.length}
            </span>
          </p>
        </div>
        <Badge
          variant="outline"
          className="text-meta"
          style={{ color: role.color, borderColor: `${role.color}50` }}
        >
          Nível {role.level}
        </Badge>
      </Card>

      <div className="space-y-4">
        {Object.entries(grouped)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([module, perms]) => (
            <Card key={module} className="p-5">
              <h3 className="text-body-sm font-bold text-foreground capitalize mb-3">{module}</h3>
              <div className="grid gap-2 md:grid-cols-2">
                {perms.map((p) => {
                  const has = granted.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => void toggle(p)}
                      disabled={!canEdit || savingId === p.id}
                      aria-pressed={has}
                      title={
                        canEdit
                          ? has
                            ? 'Retirar permissão'
                            : 'Conceder permissão'
                          : 'Só administrador pode alterar'
                      }
                      className={`flex items-start gap-2 p-2.5 rounded-lg text-left w-full transition-colors ${
                        has ? 'bg-secondary/40' : 'bg-secondary/10 opacity-50'
                      } ${canEdit ? 'hover:border-primary/40 border border-transparent' : 'cursor-not-allowed'}`}
                    >
                      {savingId === p.id ? (
                        <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0 mt-0.5" />
                      ) : has ? (
                        <CheckCircle2 className="w-4 h-4 text-nexus-emerald shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <code className="text-meta font-mono text-foreground truncate block">
                          {p.key}
                        </code>
                        <p className="text-meta text-muted-foreground line-clamp-1">{p.name}</p>
                      </div>
                      {p.category && (
                        <Badge
                          variant="outline"
                          className={`text-[9px] shrink-0 ${CATEGORY_COLORS[p.category] ?? ''}`}
                        >
                          {p.category}
                        </Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            </Card>
          ))}
      </div>
    </div>
  );
}

import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useIsPlatformAdmin } from '@/hooks/useIsPlatformAdmin';

/** Telas cujas RPCs só atendem admin da plataforma. */
export function PlatformAdminOnly({ children }: { children: ReactNode }) {
  const isPlatformAdmin = useIsPlatformAdmin();
  if (isPlatformAdmin === null) return null;
  if (!isPlatformAdmin) return <Navigate to="/agents" replace />;
  return <>{children}</>;
}

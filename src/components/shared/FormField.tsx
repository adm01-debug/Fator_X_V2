import * as React from 'react';

import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';

interface FormFieldProps {
  /** Rótulo exibido acima do campo. */
  label: React.ReactNode;
  /** `id` do controle; liga `htmlFor`, `id` e os ids de ajuda/erro. */
  htmlFor?: string;
  /** Texto de ajuda abaixo do campo. */
  help?: React.ReactNode;
  /** Mensagem de erro; quando presente substitui a ajuda e marca o controle como inválido. */
  error?: React.ReactNode;
  /** Marca visual de obrigatório junto ao rótulo. */
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Campo de formulário com rótulo, ajuda e erro para formulários simples que
 * guardam o estado no próprio componente. Dentro do react-hook-form use o
 * `FormField` de `@/components/ui/form`.
 */
const FormField = React.forwardRef<HTMLDivElement, FormFieldProps>(
  ({ label, htmlFor, help, error, required, className, children }, ref) => {
    const autoId = React.useId();
    const id = htmlFor ?? autoId;
    const helpId = help ? `${id}-help` : undefined;
    const errorId = error ? `${id}-error` : undefined;

    const control = React.isValidElement<Record<string, unknown>>(children)
      ? React.cloneElement(children, {
          id: children.props.id ?? id,
          'aria-invalid': error ? true : undefined,
          'aria-describedby':
            [helpId, errorId].filter(Boolean).join(' ') ||
            (children.props['aria-describedby'] as string | undefined),
        })
      : children;

    return (
      <div ref={ref} className={cn('space-y-2', className)}>
        <Label htmlFor={id} className={cn(error && 'text-destructive')}>
          {label}
          {required && (
            <span className="ml-1 text-destructive" aria-hidden="true">
              *
            </span>
          )}
        </Label>
        {control}
        {error ? (
          <p id={errorId} className="text-body-sm font-medium text-destructive">
            {error}
          </p>
        ) : (
          help && (
            <p id={helpId} className="text-body-sm text-muted-foreground">
              {help}
            </p>
          )
        )}
      </div>
    );
  },
);
FormField.displayName = 'FormField';

export { FormField };
export type { FormFieldProps };

/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Accessible pill badge primitive for event categories, seat stock status,
 *    and booking confirmation/cancellation states.
 * 2. Why This Design Is Optimal:
 *    Maps semantic variants (`indigo`, `emerald`, `amber`, `rose`, `slate`) to
 *    high-contrast Tailwind classes centrally for consistent visual hierarchy.
 * 3. Invariants & Trade-offs:
 *    Stateless presentational component with zero domain or API imports.
 */
import type { ReactNode } from 'react';

export type BadgeVariant = 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  indigo: 'bg-brand-50 text-brand-700 ring-brand-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export interface BadgeProps {
  readonly variant?: BadgeVariant;
  readonly children: ReactNode;
  readonly className?: string;
}

export function Badge({ variant = 'slate', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

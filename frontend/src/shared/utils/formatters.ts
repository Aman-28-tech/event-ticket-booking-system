/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Provides pure formatting and temporal boundary predicates for currency,
 *    exact cent multiplication, UTC-to-local date rendering, and category/status labels.
 * 2. Why This Design Is Optimal:
 *    Computing booking subtotal previews in integer cents (`Math.round(price * 100) * qty`)
 *    prevents IEEE-754 artifacts like `$59.97000000000001` in the booking modal,
 *    while centralizing `isEventStarted` keeps UI button guards consistent with backend rules.
 * 3. Invariants & Trade-offs:
 *    Assumes backend timestamps arrive as ISO-8601 UTC strings; gracefully
 *    handles malformed strings without throwing during render.
 */
import type { BadgeVariant } from '../components/Badge';

const CATEGORY_VARIANTS: Record<string, BadgeVariant> = {
  concert: 'indigo',
  conference: 'slate',
  sports: 'emerald',
  theatre: 'amber',
};

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(amount: string | number): string {
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(numeric)) {
    return '$0.00';
  }
  return currencyFormatter.format(numeric);
}

export function computeTotalPreview(unitPrice: string, tickets: number): string {
  const cents = Math.round(Number(unitPrice) * 100);
  if (!Number.isFinite(cents) || !Number.isInteger(tickets) || tickets < 1) {
    return formatCurrency(0);
  }
  return formatCurrency((cents * tickets) / 100);
}

export function formatEventDateTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function isEventStarted(isoUtc: string, referenceNow: Date = new Date()): boolean {
  const parsed = new Date(isoUtc);
  if (Number.isNaN(parsed.getTime())) {
    return true;
  }
  return parsed.getTime() <= referenceNow.getTime();
}

export function toLocalDateTimeInputValue(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatCategoryLabel(category: string): string {
  const clean = category.trim();
  if (!clean) {
    return 'Event';
  }
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

export function getCategoryBadgeVariant(category: string): BadgeVariant {
  return CATEGORY_VARIANTS[category.trim().toLowerCase()] ?? 'indigo';
}

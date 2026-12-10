/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Multi-criteria event search bar supporting name, venue, category, date
 *    range, and price range filters with explicit Apply and Reset actions.
 * 2. Why This Design Is Optimal:
 *    Validates range bounds (`minPrice <= maxPrice`, `startDate <= endDate`)
 *    inline before sending requests while keeping filter controls responsive
 *    across desktop and mobile viewports.
 * 3. Invariants & Trade-offs:
 *    Uses explicit Apply/Submit rather than firing on every keystroke so multi-field
 *    queries do not trigger unnecessary network chatter or stale responses.
 */
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../../shared/components/Button';
import type { EventSearchFilters } from '../../../shared/types/api.types';

export interface EventFiltersProps {
  readonly onApply: (filters: EventSearchFilters) => void;
  readonly onReset: () => void;
  readonly loading?: boolean;
  readonly resetSignal?: number;
}

const CATEGORIES = ['', 'concert', 'conference', 'sports', 'theatre'] as const;

export function EventFilters({
  onApply,
  onReset,
  loading = false,
  resetSignal = 0,
}: EventFiltersProps) {
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const clearInputs = useCallback(() => {
    setName('');
    setVenue('');
    setCategory('');
    setStartDate('');
    setEndDate('');
    setMinPrice('');
    setMaxPrice('');
    setRangeError(null);
  }, []);

  useEffect(() => {
    if (resetSignal > 0) {
      clearInputs();
    }
  }, [resetSignal, clearInputs]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setRangeError(null);

    if (startDate && endDate && startDate > endDate) {
      setRangeError('Start date cannot be after end date.');
      return;
    }

    if (minPrice.trim() && maxPrice.trim() && Number(minPrice) > Number(maxPrice)) {
      setRangeError('Minimum price cannot exceed maximum price.');
      return;
    }

    onApply({
      name: name.trim() || undefined,
      venue: venue.trim() || undefined,
      category: category || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      minPrice: minPrice.trim() || undefined,
      maxPrice: maxPrice.trim() || undefined,
    });
  };

  const handleReset = () => {
    clearInputs();
    onReset();
  };

  const inputClass =
    'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200';

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-4">
          <label htmlFor="filter-name" className="mb-1 block text-xs font-semibold text-slate-600">
            Event Name
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              id="filter-name"
              type="text"
              placeholder="Search concerts, summits..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="filter-venue" className="mb-1 block text-xs font-semibold text-slate-600">
            Venue
          </label>
          <input
            id="filter-venue"
            type="text"
            placeholder="City or arena"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="filter-category"
            className="mb-1 block text-xs font-semibold text-slate-600"
          >
            Category
          </label>
          <select
            id="filter-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            {CATEGORIES.map((cat) => (
              <option key={cat || 'all'} value={cat}>
                {cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : 'All categories'}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end gap-2 md:col-span-3">
          <Button type="submit" loading={loading} className="flex-1">
            Apply
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setShowAdvanced((prev) => !prev)}
            aria-expanded={showAdvanced}
            aria-label="Toggle date and price filters"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={handleReset}
            aria-label="Reset filters"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {showAdvanced && (
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="filter-start-date"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              From Date
            </label>
            <input
              id="filter-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="filter-end-date"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              To Date
            </label>
            <input
              id="filter-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="filter-min-price"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Min Price ($)
            </label>
            <input
              id="filter-min-price"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="filter-max-price"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Max Price ($)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min="0"
              step="0.01"
              placeholder="500.00"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      )}

      {rangeError && (
        <p role="alert" className="mt-3 text-xs font-semibold text-rose-600">
          {rangeError}
        </p>
      )}
    </form>
  );
}

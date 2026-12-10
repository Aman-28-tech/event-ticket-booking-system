/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Verifies `EventFilters` range validation (`minPrice > maxPrice`,
 *    `startDate > endDate`), filter submission, Reset button, and external `resetSignal`.
 * 2. Why This Design Is Optimal:
 *    Asserts both UI validation error feedback and synchronized input clearing
 *    without network mocking overhead.
 * 3. Invariants & Trade-offs:
 *    Confirms invalid ranges block `onApply` invocation cleanly.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventFilters } from '../features/events/components/EventFilters';

describe('EventFilters', () => {
  it('blocks inverted date or price ranges before calling onApply', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    render(<EventFilters onApply={onApply} onReset={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /toggle date and price filters/i }));

    await user.type(screen.getByLabelText(/min price/i), '200');
    await user.type(screen.getByLabelText(/max price/i), '50');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/minimum price cannot exceed/i);
    expect(onApply).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/min price/i));
    await user.clear(screen.getByLabelText(/max price/i));
    await user.type(screen.getByLabelText(/from date/i), '2027-05-10');
    await user.type(screen.getByLabelText(/to date/i), '2027-05-01');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/start date cannot be after/i);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('emits normalized filters on Apply and clears fields via Reset or external resetSignal', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const onReset = vi.fn();

    const { rerender } = render(
      <EventFilters onApply={onApply} onReset={onReset} resetSignal={0} />,
    );

    const nameInput = screen.getByLabelText(/event name/i);
    await user.type(nameInput, '  Jazz  ');
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Jazz', category: 'concert' }),
    );

    rerender(<EventFilters onApply={onApply} onReset={onReset} resetSignal={1} />);
    expect(nameInput).toHaveValue('');
    expect(screen.getByLabelText(/category/i)).toHaveValue('');

    await user.type(nameInput, 'Rock');
    await user.click(screen.getByRole('button', { name: /reset filters/i }));
    expect(nameInput).toHaveValue('');
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

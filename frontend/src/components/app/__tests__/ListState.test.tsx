import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';
import { ListState } from '../ListState';

type Props = Partial<Parameters<typeof ListState<string>>[0]>;

function show(props: Props) {
  return render(
    <ListState<string> data={[]} error={null} loading={false} retry={vi.fn()} empty="Κενό" {...props}>
      {(items) => <p>{items.join()}</p>}
    </ListState>,
  );
}

const apiError = (status: number) => new ApiError(el.errors.byStatus[403], status, null, null);

describe('ListState', () => {
  it('shows the translated 403 message', () => {
    show({ error: apiError(403) });
    expect(screen.getByRole('alert')).toHaveTextContent(el.errors.byStatus[403]);
    expect(screen.queryByText(el.states.errorText)).not.toBeInTheDocument();
  });

  it.each([403, 404])('hides retry for %i', (status) => {
    show({ error: apiError(status) });
    expect(screen.queryByRole('button', { name: el.states.retry })).not.toBeInTheDocument();
  });

  it('offers retry for a server error', () => {
    show({ error: apiError(500) });
    expect(screen.getByRole('button', { name: el.states.retry })).toBeInTheDocument();
  });

  it('never shows the message of an error that did not come from the API', () => {
    show({ error: new TypeError('Cannot read properties of undefined') as ApiError });
    expect(screen.getByRole('alert')).toHaveTextContent(el.states.errorText);
    expect(screen.queryByText(/Cannot read/)).not.toBeInTheDocument();
  });

  it('renders the empty hint and action', () => {
    show({ emptyText: 'Υπόδειξη', emptyAction: <button>Ενέργεια</button> });
    expect(screen.getByText('Υπόδειξη')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ενέργεια' })).toBeInTheDocument();
  });

  it('announces loading', () => {
    show({ loading: true, data: null });
    expect(screen.getByRole('status')).toHaveTextContent(el.states.loading);
  });
});

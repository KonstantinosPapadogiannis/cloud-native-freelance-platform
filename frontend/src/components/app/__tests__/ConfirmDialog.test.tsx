import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../ConfirmDialog';
import el from '@/i18n/el';

const title = 'Να διαγραφεί ο χρήστης «Ελένη»;';

function setup(onConfirm: () => Promise<void>, tone?: 'destructive' | 'brand') {
  render(
    <ConfirmDialog
      trigger={<button type="button">Διαγραφή</button>}
      title={title}
      description="Ο λογαριασμός σβήνεται οριστικά."
      confirmLabel="Διαγραφή χρήστη"
      onConfirm={onConfirm}
      tone={tone}
    />,
  );
  return userEvent.setup();
}

describe('ConfirmDialog', () => {
  it('opensWithFocusOnCancel', async () => {
    const user = setup(vi.fn(async () => {}));

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));

    const dialog = await screen.findByRole('alertdialog', { name: title });
    expect(dialog).toHaveAccessibleDescription('Ο λογαριασμός σβήνεται οριστικά.');
    expect(screen.getByRole('button', { name: el.app.cancel })).toHaveFocus();
  });

  it('escapeClosesAndReturnsFocus', async () => {
    const onConfirm = vi.fn(async () => {});
    const user = setup(onConfirm);
    const trigger = screen.getByRole('button', { name: 'Διαγραφή' });

    await user.click(trigger);
    await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirmRunsOnce', async () => {
    const onConfirm = vi.fn(() => new Promise<void>(() => {}));
    const user = setup(onConfirm);

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));
    const confirm = await screen.findByRole('button', { name: 'Διαγραφή χρήστη' });
    await user.dblClick(confirm);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('refusalStaysInTheDialog', async () => {
    const user = setup(vi.fn(async () => Promise.reject(new Error('Ο χρήστης έχει projects σε εξέλιξη.'))));

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));
    await user.click(await screen.findByRole('button', { name: 'Διαγραφή χρήστη' }));

    const dialog = screen.getByRole('alertdialog', { name: title });
    expect(await screen.findByRole('alert')).toHaveTextContent('Ο χρήστης έχει projects σε εξέλιξη.');
    expect(dialog).toContainElement(screen.getByRole('alert'));
    expect(screen.getByRole('button', { name: 'Διαγραφή χρήστη' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Διαγραφή χρήστη' })).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: el.app.cancel })).toBeEnabled();
  });

  it('successCloses', async () => {
    const onConfirm = vi.fn(async () => {});
    const user = setup(onConfirm);

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));
    await user.click(await screen.findByRole('button', { name: 'Διαγραφή χρήστη' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('reopensWithoutTheOldRefusal', async () => {
    const user = setup(vi.fn(async () => Promise.reject(new Error('Άρνηση'))));

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));
    await user.click(await screen.findByRole('button', { name: 'Διαγραφή χρήστη' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: el.app.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));

    await screen.findByRole('alertdialog');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('confirmIsDestructiveByDefault', async () => {
    const user = setup(vi.fn(async () => {}));

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));

    expect(await screen.findByRole('button', { name: 'Διαγραφή χρήστη' })).toHaveClass('bg-destructive');
  });

  it('brandToneForSafeActions', async () => {
    const user = setup(
      vi.fn(async () => {}),
      'brand',
    );

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));

    const confirm = await screen.findByRole('button', { name: 'Διαγραφή χρήστη' });
    expect(confirm).toHaveClass('bg-brand');
    expect(confirm).not.toHaveClass('bg-destructive');
  });

  it('scrollStaysInTheDialog', async () => {
    const user = setup(vi.fn(async () => {}));

    await user.click(screen.getByRole('button', { name: 'Διαγραφή' }));

    expect(await screen.findByRole('alertdialog')).toHaveClass('overscroll-contain');
  });
});

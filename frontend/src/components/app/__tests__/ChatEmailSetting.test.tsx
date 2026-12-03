import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/app', () => ({ getNotificationSettings: vi.fn(), saveNotificationSettings: vi.fn() }));

import * as app from '@/api/app';
import { ChatEmailSetting } from '../ChatEmailSetting';

const m = vi.mocked(app);
const toggle = () => screen.findByRole('switch', { name: 'Email για αδιάβαστα μηνύματα' });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('chat email setting', () => {
  it('shows the saved value', async () => {
    m.getNotificationSettings.mockResolvedValue({ chatEmail: false });
    render(<ChatEmailSetting />);
    expect(await toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('heading', { name: 'Ειδοποιήσεις email' })).toBeInTheDocument();
  });

  it('saves by itself when toggled', async () => {
    m.getNotificationSettings.mockResolvedValue({ chatEmail: true });
    m.saveNotificationSettings.mockResolvedValue({ chatEmail: false });
    render(<ChatEmailSetting />);
    await userEvent.click(await toggle());
    expect(m.saveNotificationSettings).toHaveBeenCalledWith({ chatEmail: false });
    expect(await toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('goes back and says so when the change is not saved', async () => {
    m.getNotificationSettings.mockResolvedValue({ chatEmail: true });
    m.saveNotificationSettings.mockRejectedValue(new Error('down'));
    render(<ChatEmailSetting />);
    await userEvent.click(await toggle());
    expect(await screen.findByRole('alert')).toHaveTextContent('Η αλλαγή δεν αποθηκεύτηκε. Δοκίμασε ξανά.');
    expect(await toggle()).toHaveAttribute('aria-checked', 'true');
  });

  it('shows loading, then an error that can be retried', async () => {
    m.getNotificationSettings.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ chatEmail: true });
    render(<ChatEmailSetting />);
    expect(screen.getByRole('status', { name: 'Φόρτωση ρύθμισης' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Δοκίμασε ξανά' }));
    await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'true'));
  });
});

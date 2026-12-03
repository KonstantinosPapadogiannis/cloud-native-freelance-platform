import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getNotificationSettings: vi.fn(() => new Promise(() => {})),
  saveNotificationSettings: vi.fn(),
  getClientProfile: vi.fn(),
  uploadClientAvatar: vi.fn(),
  removeClientAvatar: vi.fn(),
  saveClientName: vi.fn(),
}));

import * as app from '@/api/app';
import Profile from '../Profile';

const m = vi.mocked(app);
const base = { username: 'maria', email: 'maria@example.test' };
const png = () => new File([new Uint8Array([1, 2, 3])], 'me.png', { type: 'image/png' });

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

describe('client profile', () => {
  it('shows the account details and offers to add a photo when there is none', async () => {
    m.getClientProfile.mockResolvedValue({ ...base, avatarUrl: null });
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    expect(await screen.findByText('maria@example.test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Προσθήκη φωτογραφίας' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Αφαίρεση φωτογραφίας' })).not.toBeInTheDocument();
  });

  it('saves the display name and shows it as the heading', async () => {
    m.getClientProfile.mockResolvedValue({ ...base, avatarUrl: null, displayName: null });
    m.saveClientName.mockResolvedValue({ ...base, avatarUrl: null, displayName: 'Καφεκοπτείο Άλεστο' });
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    await userEvent.type(await screen.findByLabelText('Εμφανιζόμενο όνομα'), ' Καφεκοπτείο Άλεστο ');
    await userEvent.click(screen.getByRole('button', { name: 'Αποθήκευση' }));
    expect(await screen.findByText('Το όνομα αποθηκεύτηκε.')).toBeInTheDocument();
    expect(m.saveClientName).toHaveBeenCalledWith('Καφεκοπτείο Άλεστο');
    expect(screen.getByRole('heading', { name: 'Καφεκοπτείο Άλεστο' })).toBeInTheDocument();
  });

  it('uploads a photo and confirms it', async () => {
    m.getClientProfile.mockResolvedValue({ ...base, avatarUrl: null });
    m.uploadClientAvatar.mockResolvedValue({ ...base, avatarUrl: '/api/public/media/img-1.png' });
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    await userEvent.upload(await screen.findByLabelText('Προσθήκη φωτογραφίας'), png());
    expect(await screen.findByText('Η φωτογραφία ενημερώθηκε.')).toBeInTheDocument();
    expect(m.uploadClientAvatar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Αφαίρεση φωτογραφίας' })).toBeInTheDocument();
  });

  it('shows the backend error when the upload fails', async () => {
    m.getClientProfile.mockResolvedValue({ ...base, avatarUrl: null });
    m.uploadClientAvatar.mockRejectedValue(new Error('Server down'));
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    await userEvent.upload(await screen.findByLabelText('Προσθήκη φωτογραφίας'), png());
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
  });

  it('refuses a non-image or oversized file without calling the backend', async () => {
    m.getClientProfile.mockResolvedValue({ ...base, avatarUrl: null });
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    const input = await screen.findByLabelText('Προσθήκη φωτογραφίας');
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(input, new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Επιτρέπονται μόνο εικόνες');
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    await user.upload(input, big);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('5 MB'));
    expect(m.uploadClientAvatar).not.toHaveBeenCalled();
  });

  it('removes an existing photo', async () => {
    m.getClientProfile.mockResolvedValue({ ...base, avatarUrl: '/api/public/media/img-1.png' });
    m.removeClientAvatar.mockResolvedValue({ ...base, avatarUrl: null });
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Αφαίρεση φωτογραφίας' }));
    expect(await screen.findByText('Η φωτογραφία αφαιρέθηκε.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Προσθήκη φωτογραφίας' })).toBeInTheDocument();
  });
});

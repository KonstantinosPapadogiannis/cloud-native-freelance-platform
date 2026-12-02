import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUser, Role } from '@/api/appTypes';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getUsers: vi.fn(),
  setUserVerified: vi.fn(),
  deleteUser: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock('@/lib/session', async (original) => ({
  ...(await original<typeof import('@/lib/session')>()),
  getSession: () => ({ username: 'admin', role: 'ADMIN' }),
}));

import * as app from '@/api/app';
import Users from '../Users';

const m = vi.mocked(app);
const t = el.app.admin;

const person = (id: number, username: string, role: Role): AdminUser => ({
  id,
  username,
  displayName: username,
  avatarUrl: null,
  email: `${username}@example.test`,
  role,
  verified: true,
});

function setup() {
  render(
    <MemoryRouter>
      <Users />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

async function openNewUser(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: t.newUser }));
  return screen.getByRole('form', { name: t.newUser });
}

async function fillNewUser(user: ReturnType<typeof userEvent.setup>, form: HTMLElement) {
  await user.type(within(form).getByLabelText(t.userFields.username), 'eleni.k');
  await user.type(within(form).getByLabelText(t.userFields.email), 'eleni@example.test');
  await user.type(within(form).getByLabelText(t.userFields.password), 'longpass1');
  await user.selectOptions(within(form).getByLabelText(t.userFields.role), 'FREELANCER');
}

// The API client already turns the code into its Greek text, as it does in the app.
const refusal = (code: keyof typeof el.errors.byCode) => new ApiError(el.errors.byCode[code], 409, code, null);
/** Success messages are announced politely; the page has other live regions too (the refresh time). */
const announced = async (text: string) =>
  expect((await screen.findByText(text)).closest('[role="status"]')).not.toBeNull();

describe('admin users page', () => {
  beforeEach(() => {
    m.getUsers.mockResolvedValue([
      person(1, 'admin', 'ADMIN'),
      person(3, 'sofia', 'ADMIN'),
      person(7, 'nikos', 'CLIENT'),
    ]);
    m.createUser.mockResolvedValue(undefined);
    m.updateUser.mockResolvedValue(undefined);
    m.setUserVerified.mockResolvedValue(undefined as never);
    m.deleteUser.mockResolvedValue(undefined as never);
  });

  it('createsAndApprovesANewUser', async () => {
    const user = setup();
    const form = await openNewUser(user);
    await fillNewUser(user, form);
    expect(within(form).getByRole('checkbox', { name: t.approveNow })).toBeChecked();

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    await announced(t.userCreatedApproved);
    expect(m.createUser).toHaveBeenCalledWith({
      username: 'eleni.k',
      email: 'eleni@example.test',
      password: 'longpass1',
      role: 'FREELANCER',
    });
    expect(m.setUserVerified).toHaveBeenCalledWith('eleni.k', true, 'Εγκρίθηκε από τον διαχειριστή.');
    expect(m.createUser.mock.invocationCallOrder[0]).toBeLessThan(m.setUserVerified.mock.invocationCallOrder[0]);
    expect(screen.queryByRole('form', { name: t.newUser })).not.toBeInTheDocument();
    await waitFor(() => expect(m.getUsers).toHaveBeenCalledTimes(2));
  });

  it('createWithoutApprovalSkipsTheSecondCall', async () => {
    const user = setup();
    const form = await openNewUser(user);
    await fillNewUser(user, form);
    await user.click(within(form).getByRole('checkbox', { name: t.approveNow }));

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    await announced(t.userCreated);
    expect(m.createUser).toHaveBeenCalledTimes(1);
    expect(m.setUserVerified).not.toHaveBeenCalled();
  });

  it('createdButNotApproved', async () => {
    m.setUserVerified.mockRejectedValue(new ApiError('down', 503, null, null));
    const user = setup();
    const form = await openNewUser(user);
    await fillNewUser(user, form);

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.createdNotApproved);
    expect(screen.queryByRole('form', { name: t.newUser })).not.toBeInTheDocument();
    await waitFor(() => expect(m.getUsers).toHaveBeenCalledTimes(2));
  });

  it('editSendsNullPasswordWhenLeftBlank', async () => {
    const user = setup();
    await user.click(await screen.findByRole('button', { name: t.editUserFor('nikos') }));
    const form = screen.getByRole('form', { name: t.editUserTitle('nikos') });
    expect(within(form).getByLabelText(t.userFields.newPassword)).toHaveAccessibleDescription(t.passwordKeepHint);
    expect(within(form).queryByRole('checkbox', { name: t.approveNow })).not.toBeInTheDocument();
    const email = within(form).getByLabelText(t.userFields.email);
    await user.clear(email);
    await user.type(email, 'new@example.test');

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    await announced(t.saved);
    expect(m.updateUser).toHaveBeenCalledWith(7, {
      username: 'nikos',
      email: 'new@example.test',
      password: null,
      role: 'CLIENT',
    });
  });

  it('clientChecksBeforeSending', async () => {
    const user = setup();
    const form = await openNewUser(user);
    const name = within(form).getByLabelText(t.userFields.username);
    const email = within(form).getByLabelText(t.userFields.email);
    const password = within(form).getByLabelText(t.userFields.password);
    const save = within(form).getByRole('button', { name: el.app.save });

    await user.type(email, 'eleni@example.test');
    await user.type(password, 'longpass1');
    await user.click(save);
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(el.auth.usernameRequired);

    await user.type(name, 'eleni.k');
    await user.clear(email);
    await user.type(email, 'eleni@');
    await user.click(save);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription(el.auth.emailInvalid);

    await user.clear(email);
    await user.type(email, 'eleni@example.test');
    await user.clear(password);
    await user.type(password, 'short');
    await user.click(save);
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveFocus();
    expect(password).toHaveAccessibleDescription(el.auth.passwordShort);

    expect(m.createUser).not.toHaveBeenCalled();
    expect(m.setUserVerified).not.toHaveBeenCalled();
  });

  it('backendRefusalShowsInTheForm', async () => {
    m.createUser.mockRejectedValue(refusal('USERNAME_TAKEN'));
    const user = setup();
    const form = await openNewUser(user);
    await fillNewUser(user, form);

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(el.errors.byCode.USERNAME_TAKEN);
    expect(screen.getByRole('form', { name: t.newUser })).toBeInTheDocument();
    expect(m.setUserVerified).not.toHaveBeenCalled();
    expect(m.getUsers).toHaveBeenCalledTimes(1);
  });

  it('ownRowHasNoEditOrDelete', async () => {
    setup();
    await screen.findByText('nikos');
    const own = screen.getByText('admin').closest('li')!;

    expect(within(own).getByText(t.you)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.editUserFor('admin') })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.revokeFor('admin') })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.revokeFor('sofia') })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.deleteUserFor('admin') })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.editUserFor('sofia') })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.deleteUserFor('sofia') })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.deleteUserFor('nikos') })).toBeInTheDocument();
  });

  it('deleteAsksFirstAndShowsRefusal', async () => {
    m.deleteUser.mockRejectedValue(refusal('USER_IN_USE'));
    const user = setup();
    await user.click(await screen.findByRole('button', { name: t.deleteUserFor('nikos') }));

    const dialog = await screen.findByRole('alertdialog', { name: t.confirmDeleteUser('nikos') });
    expect(dialog).toHaveAccessibleDescription(t.deleteUserText);
    expect(m.deleteUser).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: t.deleteUserConfirm }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(el.errors.byCode.USER_IN_USE);
    expect(m.deleteUser).toHaveBeenCalledWith(7);
    expect(m.getUsers).toHaveBeenCalledTimes(1);
  });

  it('deletingTheEditedUserClosesTheForm', async () => {
    const user = setup();
    await user.click(await screen.findByRole('button', { name: t.editUserFor('nikos') }));
    expect(screen.getByRole('form', { name: t.editUserTitle('nikos') })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.deleteUserFor('nikos') }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t.deleteUserConfirm }));

    await announced(t.userDeleted);
    expect(screen.queryByRole('form', { name: t.editUserTitle('nikos') })).not.toBeInTheDocument();
  });

  it('deleteConfirmedReloadsTheList', async () => {
    const user = setup();
    await user.click(await screen.findByRole('button', { name: t.deleteUserFor('nikos') }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: t.deleteUserConfirm }));

    await announced(t.userDeleted);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(m.getUsers).toHaveBeenCalledTimes(2));
  });
});

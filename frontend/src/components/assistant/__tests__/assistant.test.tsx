import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseAssistant } from '@/hooks/useAssistant';

vi.unmock('react-router-dom');
vi.unmock('axios');

const hook: { value: UseAssistant } = { value: undefined as unknown as UseAssistant };
vi.mock('@/hooks/useAssistant', () => ({ useAssistant: () => hook.value }));
vi.mock('@/lib/session', () => ({ getSession: () => ({ username: 'maria', role: 'CLIENT' }) }));

import el from '@/i18n/el';
import { AssistantLauncher } from '../AssistantLauncher';
import AssistantPanel from '../AssistantPanel';
import { AuroraOrb } from '../AuroraOrb';
import { ConfirmCard } from '../ConfirmCard';
import { entityHref } from '@/lib/entityHref';
import { Markdown } from '../Markdown';

function makeHook(over: Partial<UseAssistant> = {}): UseAssistant {
  return {
    messages: [],
    status: 'idle',
    pending: [],
    error: null,
    canRetry: false,
    send: vi.fn(),
    stop: vi.fn(),
    retry: vi.fn(),
    confirm: vi.fn().mockResolvedValue(undefined),
    conversationId: null,
    conversations: [],
    loadingHistory: false,
    openConversation: vi.fn(),
    newConversation: vi.fn(),
    removeConversation: vi.fn(),
    refreshConversations: vi.fn(),
    ...over,
  };
}

function mockMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: reduce && q.includes('reduced-motion'),
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  hook.value = makeHook();
  mockMotion(false);
});

describe('panel input', () => {
  it('Enter sends, Shift+Enter does not', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssistantPanel role="CLIENT" onClose={() => {}} />
      </MemoryRouter>,
    );
    const box = screen.getByLabelText(el.assistant.inputLabel);
    await user.type(box, 'γεια{Shift>}{Enter}{/Shift}');
    expect(hook.value.send).not.toHaveBeenCalled();
    await user.type(box, '{Enter}');
    expect(hook.value.send).toHaveBeenCalledTimes(1);
  });

  it('shows the role suggestions and sends the picked one', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssistantPanel role="CLIENT" onClose={() => {}} />
      </MemoryRouter>,
    );
    await user.click(screen.getByText(el.assistant.suggestions.CLIENT[0]));
    expect(hook.value.send).toHaveBeenCalledWith(el.assistant.suggestions.CLIENT[0]);
  });

  it('asks anonymous visitors to sign in and offers no input', () => {
    render(
      <MemoryRouter>
        <AssistantPanel role={null} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: el.assistant.login.cta })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText(el.assistant.inputLabel)).toBeNull();
  });
});

describe('launcher', () => {
  it('opens lazily, Esc closes and returns focus to the launcher, Ctrl+K opens', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: el.assistant.open }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: el.assistant.open })).toHaveFocus();
    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('imports the panel only dynamically', () => {
    const src = readFileSync(join(__dirname, '..', 'AssistantLauncher.tsx'), 'utf8');
    expect(src).not.toMatch(/from '\.\/AssistantPanel'/);
    expect(src).toMatch(/import\('\.\/AssistantPanel'\)/);
  });
});

describe('confirm card', () => {
  it('disables both buttons once expired', () => {
    const action = {
      id: 'a1',
      tool: 'post_project',
      title: 'Νέα αγγελία',
      params: [{ label: 'Τίτλος', value: 'Site' }],
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      messageId: 'm1',
    };
    render(<ConfirmCard action={action} onDecide={vi.fn()} />);
    expect(screen.getByRole('button', { name: el.assistant.confirm.approve })).toBeDisabled();
    expect(screen.getByRole('button', { name: el.assistant.confirm.cancel })).toBeDisabled();
    expect(screen.getByText(el.assistant.confirm.expired)).toBeInTheDocument();
  });

  it('shows no buttons while the action is executing', () => {
    const action = {
      id: 'a3',
      tool: 'post_project',
      title: 'Νέα αγγελία',
      params: [],
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      messageId: 'm1',
      status: 'EXECUTING' as const,
    };
    render(<ConfirmCard action={action} onDecide={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(el.assistant.confirm.executing)).toBeInTheDocument();
  });

  it('approves while it is still valid', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    const action = {
      id: 'a2',
      tool: 'post_project',
      title: 'Νέα αγγελία',
      params: [],
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      messageId: 'm1',
    };
    render(<ConfirmCard action={action} onDecide={onDecide} />);
    await userEvent.click(screen.getByRole('button', { name: el.assistant.confirm.approve }));
    expect(onDecide).toHaveBeenCalledWith('a2', true);
  });
});

describe('panel conversation list', () => {
  const conv = [{ id: 'c1', title: 'Μια συζήτηση', updatedAt: new Date().toISOString() }];

  it('new conversation clears messages', async () => {
    const newConversation = vi.fn();
    hook.value = makeHook({ conversations: conv, newConversation });
    render(
      <MemoryRouter>
        <AssistantPanel role="CLIENT" onClose={vi.fn()} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.open }));
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.new }));
    expect(newConversation).toHaveBeenCalled();
    expect(screen.queryByText(el.assistant.history.title)).toBeNull();
  });

  it('opens a conversation, and Esc returns to the messages without closing', async () => {
    const openConversation = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    hook.value = makeHook({ conversations: conv, openConversation });
    render(
      <MemoryRouter>
        <AssistantPanel role="CLIENT" onClose={onClose} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.open }));
    await userEvent.click(screen.getByText('Μια συζήτηση'));
    expect(openConversation).toHaveBeenCalledWith('c1');
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.open }));
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(el.assistant.history.title)).toBeNull();
  });
});

describe('markdown', () => {
  it('renders no raw HTML, images or script', () => {
    const { container } = render(
      <Markdown>{'**bold** <script>alert(1)</script> <img src=x onerror=alert(1)> ![x](http://e/x.png)'}</Markdown>,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('strong')).toHaveTextContent('bold');
  });

  it('renders a pipe table as a table the keyboard can scroll', () => {
    render(<Markdown>{'| Ώρα | Ενέργεια |\n|---|---|\n| 21:06 | Έγκριση |'}</Markdown>);
    expect(screen.getByRole('columnheader', { name: 'Ώρα' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Έγκριση' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: el.assistant.table })).toHaveAttribute('tabindex', '0');
  });

  it('keeps headings below the panel title and fenced code as one block', () => {
    const { container } = render(<Markdown>{'## Σύνοψη\n\n```\nline\n```'}</Markdown>);
    expect(screen.getByRole('heading', { level: 3, name: 'Σύνοψη' })).toBeInTheDocument();
    expect(container.querySelector('pre code')).toHaveTextContent('line');
  });
});

describe('orb', () => {
  it('is static under prefers-reduced-motion', () => {
    mockMotion(true);
    const { container } = render(<AuroraOrb state="thinking" />);
    expect(container.firstElementChild).toHaveAttribute('data-motion', 'static');
  });

  it('animates otherwise', () => {
    const { container } = render(<AuroraOrb state="thinking" />);
    expect(container.firstElementChild).toHaveAttribute('data-motion', 'live');
  });

  it('panel renders without spring under reduced motion', async () => {
    mockMotion(true);
    await act(async () => {
      render(
        <MemoryRouter>
          <AssistantPanel role="CLIENT" onClose={() => {}} />
        </MemoryRouter>,
      );
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('entity links', () => {
  it('links a freelancer to the public profile by username', () => {
    expect(entityHref({ kind: 'freelancer', id: 0, label: 'Μαρία Π.', username: 'maria' }, 'CLIENT')).toBe(
      '/freelancers/maria',
    );
  });

  it('falls back to the talent search without a username', () => {
    expect(entityHref({ kind: 'freelancer', id: 0, label: 'Μαρία' }, 'CLIENT')).toBe(
      '/talent?q=%CE%9C%CE%B1%CF%81%CE%AF%CE%B1',
    );
  });
});

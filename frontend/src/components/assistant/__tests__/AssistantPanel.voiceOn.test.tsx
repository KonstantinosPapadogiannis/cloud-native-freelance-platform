/**
 * Voice on: the panel hands the lazy voice layer a read-only view of the assistant (no confirm),
 * a composer handle, an Escape hook and two DOM slots. The layer itself is mocked here.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as memory from '@/api/assistantMemory';
import type { VoiceLayerProps } from '@/voice/VoiceLayer';

const layer = vi.hoisted(() => ({ props: null as VoiceLayerProps | null }));

vi.unmock('react-router-dom');
vi.mock('@/api/client', () => ({ api: {} }));
vi.mock('@/api/assistantMemory', async (orig) => ({
  ...(await orig<typeof import('@/api/assistantMemory')>()),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ getSession: () => ({ username: 'maria', role: 'CLIENT' }) }));
vi.mock('@/voice/flag', () => ({ VOICE_ENABLED: true, loadVoiceLayer: () => import('@/voice/VoiceLayer') }));
vi.mock('@/voice/VoiceLayer', () => ({
  default: (props: VoiceLayerProps) => {
    layer.props = props;
    return null;
  },
}));

import el from '@/i18n/el';
import type { Role } from '@/api/appTypes';
import AssistantPanel from '../AssistantPanel';

beforeEach(() => {
  layer.props = null;
  localStorage.setItem('token', 'tok');
  vi.mocked(memory.listConversations).mockReset().mockResolvedValue([]);
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: false,
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

function renderPanel(role: Role | null = 'CLIENT', onClose = () => {}) {
  return render(
    <MemoryRouter initialEntries={['/client/projects']}>
      <AssistantPanel role={role} onClose={onClose} />
    </MemoryRouter>,
  );
}

async function mounted(): Promise<VoiceLayerProps> {
  await waitFor(() => expect(layer.props?.slots.mic).toBeTruthy());
  return layer.props!;
}

describe('AssistantPanel with voice on (P4a slots)', () => {
  it('gives the layer only messages, status, pending, send and stop', async () => {
    renderPanel();
    const { assistant } = await mounted();
    expect(Object.keys(assistant).sort()).toEqual(['messages', 'pending', 'send', 'status', 'stop']);
    expect('confirm' in assistant).toBe(false);
    expect(Object.isFrozen(assistant)).toBe(true);
  });

  it('puts the bar slot between the messages and the composer, and the mic slot before send', async () => {
    renderPanel();
    const { slots } = await mounted();
    const form = screen.getByLabelText(el.assistant.inputLabel).closest('form');
    expect(slots.bar?.nextElementSibling).toBe(form);
    expect(slots.mic?.nextElementSibling).toBe(screen.getByRole('button', { name: el.assistant.send }));
    // voice.css takes their box away; it is not loaded in jsdom.
    expect(slots.bar?.dataset.voiceSlot).toBe('bar');
    expect(slots.mic?.dataset.voiceSlot).toBe('mic');
  });

  it('lets the layer write into the composer and focus it', async () => {
    renderPanel();
    const { composer } = await mounted();
    act(() => composer.appendText('δείξε μου τα ανοιχτά έργα'));
    const box = screen.getByLabelText(el.assistant.inputLabel);
    expect(box).toHaveValue('δείξε μου τα ανοιχτά έργα');
    act(() => composer.focus());
    expect(box).toHaveFocus();
  });

  it('asks the layer first on Escape and closes the panel only when it declines', async () => {
    const onClose = vi.fn();
    renderPanel('CLIENT', onClose);
    const { registerEscape } = await mounted();
    const dialog = screen.getByRole('dialog');

    registerEscape(() => true);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    registerEscape(() => false);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not load the layer for guests', async () => {
    renderPanel(null);
    await screen.findByText(el.assistant.login.text);
    // Give a lazy import time to settle, so a wrongly mounted layer would have rendered by now.
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(layer.props).toBeNull();
  });
});

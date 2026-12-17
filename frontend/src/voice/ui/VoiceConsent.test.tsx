import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UI } from '../strings';
import { VoiceConsent } from './VoiceConsent';

const setup = (microphone = true) => {
  const props = {
    onMicrophone: microphone ? vi.fn() : undefined,
    onListenOnly: vi.fn(),
    onDecline: vi.fn(),
  };
  render(<VoiceConsent {...props} />);
  return props;
};

describe('VoiceConsent', () => {
  it('is a named group that takes focus, so a screen reader reads what is sent and where', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Φωνή στον βοηθό' });
    expect(group).toHaveFocus();
    expect(group).toHaveAccessibleDescription(UI.consentText);
    expect(UI.consentText).toContain('ElevenLabs');
  });

  it.each([
    [UI.microphone, 'onMicrophone'],
    [UI.listenOnly, 'onListenOnly'],
    [UI.notNow, 'onDecline'],
  ] as const)('«%s» does only its own', async (name, handler) => {
    const props = setup();
    await userEvent.click(screen.getByRole('button', { name }));
    for (const key of ['onMicrophone', 'onListenOnly', 'onDecline'] as const) {
      expect(props[key]).toHaveBeenCalledTimes(key === handler ? 1 : 0);
    }
  });

  it('offers the microphone only when there is something to open', () => {
    setup(false);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([UI.listenOnly, UI.notNow]);
  });
});

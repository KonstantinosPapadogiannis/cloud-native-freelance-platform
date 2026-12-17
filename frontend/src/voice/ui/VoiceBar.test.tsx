import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UI } from '../strings';
import { VoiceBar, type VoiceBarProps } from './VoiceBar';

const setup = (over: Partial<VoiceBarProps> = {}) => {
  const props: VoiceBarProps = {
    line: 'Σειρά σου.',
    failed: false,
    listening: false,
    speaker: true,
    onSpeaker: vi.fn(),
    onTextOnly: vi.fn(),
    ...over,
  };
  const view = render(<VoiceBar {...props} />);
  return { props, show: (next: Partial<VoiceBarProps>) => view.rerender(<VoiceBar {...props} {...next} />) };
};
const names = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);

describe('VoiceBar', () => {
  it('shows the line, the speaker and the way out', () => {
    setup();
    expect(screen.getByText('Σειρά σου.')).toBeInTheDocument();
    expect(names()).toEqual([UI.speaker, UI.textOnly]);
  });

  it('marks a listening microphone with a dot that adds nothing to what is read', () => {
    const { show } = setup({ line: 'Σε ακούω.', listening: true });
    const line = document.querySelector('.voice-line')!;
    expect(line.textContent).toBe('Σε ακούω.');
    expect(line.querySelector('.voice-dot')).toHaveAttribute('aria-hidden', 'true');
    show({ line: 'Σειρά σου.', listening: false });
    expect(line.querySelector('.voice-dot')).toBeNull();
  });

  it('offers to follow the voice again once the user has scrolled away from it', async () => {
    const onFollow = vi.fn();
    const { show } = setup({ onInterrupt: vi.fn() });
    expect(screen.queryByRole('button', { name: UI.follow })).not.toBeInTheDocument();
    show({ onInterrupt: vi.fn(), onFollow });
    await userEvent.click(screen.getByRole('button', { name: UI.follow }));
    expect(onFollow).toHaveBeenCalledTimes(1);
    show({ failed: true, onFollow });
    expect(screen.queryByRole('button', { name: UI.follow })).not.toBeInTheDocument();
  });

  it('keeps focus in the bar when «Ακολούθησε τη φωνή» goes away', () => {
    const { show } = setup({ onInterrupt: vi.fn(), onFollow: vi.fn() });
    screen.getByRole('button', { name: UI.follow }).focus();
    show({ onInterrupt: vi.fn(), onFollow: undefined });
    expect(screen.getByRole('button', { name: UI.interrupt })).toHaveFocus();
  });

  it('tells whether answers are spoken', () => {
    const { show } = setup();
    expect(screen.getByRole('button', { name: UI.speaker })).toHaveAttribute('aria-pressed', 'true');
    show({ speaker: false });
    expect(screen.getByRole('button', { name: UI.speaker })).toHaveAttribute('aria-pressed', 'false');
  });

  it('offers «Διακοπή» only while there is something to interrupt', async () => {
    const onInterrupt = vi.fn();
    const { show } = setup({ onInterrupt });
    await userEvent.click(screen.getByRole('button', { name: UI.interrupt }));
    expect(onInterrupt).toHaveBeenCalledTimes(1);
    show({ onInterrupt: undefined });
    expect(screen.queryByRole('button', { name: UI.interrupt })).not.toBeInTheDocument();
  });

  it('suggests text only on a failure, without the speaker', () => {
    setup({ failed: true, line: 'Η φωνή δεν είναι διαθέσιμη τώρα.' });
    expect(names()).toEqual([UI.textOnly]);
  });

  it('offers another try when a press can fix the failure', async () => {
    const onRetry = vi.fn();
    setup({ failed: true, onRetry });
    expect(names()).toEqual([UI.retry, UI.textOnly]);
    await userEvent.click(screen.getByRole('button', { name: UI.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps focus when the button that had it goes away, so Esc still reaches the panel', () => {
    const { show } = setup({ onInterrupt: vi.fn() });
    screen.getByRole('button', { name: UI.interrupt }).focus();
    show({ onInterrupt: undefined });
    expect(screen.getByRole('button', { name: UI.speaker })).toHaveFocus();
    show({ failed: true });
    expect(screen.getByRole('button', { name: UI.textOnly })).toHaveFocus();
  });

  it('never takes focus it did not have', () => {
    const { show } = setup({ onInterrupt: vi.fn() });
    const outside = document.body.appendChild(document.createElement('button'));
    screen.getByRole('button', { name: UI.interrupt }).focus();
    outside.focus();
    show({ onInterrupt: undefined });
    expect(outside).toHaveFocus();
    outside.remove();
  });

  it('has no submit button: the mic slot sits inside the message form', () => {
    setup({ onInterrupt: vi.fn() });
    for (const button of screen.getAllByRole('button')) expect(button).toHaveAttribute('type', 'button');
  });
});

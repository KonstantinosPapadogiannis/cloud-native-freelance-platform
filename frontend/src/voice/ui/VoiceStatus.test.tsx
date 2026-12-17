import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceStatus } from './VoiceStatus';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('VoiceStatus', () => {
  it('announces a state only after it has held for 300 ms', () => {
    const view = render(<VoiceStatus text="Σκέφτομαι" />);
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    pass(200);
    view.rerender(<VoiceStatus text="Μιλάω" />);
    pass(299);
    expect(status).toBeEmptyDOMElement();
    pass(1);
    expect(status).toHaveTextContent('Μιλάω');
  });

  it('goes quiet when there is nothing to say', () => {
    const view = render(<VoiceStatus text="Μιλάω" />);
    pass(300);
    view.rerender(<VoiceStatus text="" />);
    pass(300);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

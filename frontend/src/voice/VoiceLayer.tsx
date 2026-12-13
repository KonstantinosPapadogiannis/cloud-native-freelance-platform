import { useEffect } from 'react';
import type { UseAssistant } from '@/hooks/useAssistant';
import './voice.css';

/** What the voice layer sees of the assistant: read-only, and never `confirm` (plan §3, §10). */
export type VoiceAssistantView = Readonly<Pick<UseAssistant, 'messages' | 'status' | 'pending' | 'send' | 'stop'>>;

export type ComposerHandle = { setText(text: string): void; focus(): void };

/**
 * Empty elements in the panel, without a box of their own (voice.css): `bar` sits between the messages and the
 * composer, `mic` sits before the send button. The layer portals the VoiceBar and the mic button into them;
 * null while not rendered.
 */
export type VoiceSlots = { bar: HTMLElement | null; mic: HTMLElement | null };

export type VoiceLayerProps = {
  assistant: VoiceAssistantView;
  composer: ComposerHandle;
  /** The panel calls the registered function first on Escape; true means voice handled it. */
  registerEscape(fn: () => boolean): void;
  slots: VoiceSlots;
};

/**
 * Entry of the lazy voice chunk, mounted by AssistantPanel only when VOICE_ENABLED and a user is signed in.
 * P4a wires the slots only; the VoiceBar, mic button and controller arrive in the next P4 steps.
 */
export default function VoiceLayer({ registerEscape }: VoiceLayerProps) {
  useEffect(() => registerEscape(() => false), [registerEscape]);
  return null;
}

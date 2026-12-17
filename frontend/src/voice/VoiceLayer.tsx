import { createPortal } from 'react-dom';
import type { UseAssistant } from '@/hooks/useAssistant';
import { useVoiceController } from './controller/useVoiceController';
import { VoiceBar } from './ui/VoiceBar';
import { VoiceButton } from './ui/VoiceButton';
import { VoiceConsent } from './ui/VoiceConsent';
import { VoiceStatus } from './ui/VoiceStatus';
import './voice.css';

/** What the voice layer sees of the assistant: read-only, and never `confirm` (plan §3, §10). */
export type VoiceAssistantView = Readonly<Pick<UseAssistant, 'messages' | 'status' | 'pending' | 'send' | 'stop'>>;

/** `appendText` adds after what is in the text box; it never replaces what the user wrote. */
export type ComposerHandle = { appendText(text: string): void; focus(): void };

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
 * It renders into the panel's two slots, and nothing at all unless the server offers voice to this user.
 */
export default function VoiceLayer(props: VoiceLayerProps) {
  const voice = useVoiceController(props);
  const { bar, mic } = props.slots;
  if (!voice.enabled) return null;
  return (
    <>
      {mic &&
        voice.mic &&
        createPortal(
          <VoiceButton ref={voice.voiceButton} asking={voice.asking} {...voice.mic} onPress={voice.onVoice} />,
          mic,
        )}
      {bar &&
        voice.asking &&
        createPortal(
          <VoiceConsent
            onMicrophone={voice.onMicrophone}
            onListenOnly={voice.onListenOnly}
            onDecline={voice.onDecline}
          />,
          bar,
        )}
      {bar &&
        voice.open &&
        createPortal(
          <>
            <VoiceBar {...voice.bar} />
            <VoiceStatus text={voice.announced} />
          </>,
          bar,
        )}
    </>
  );
}

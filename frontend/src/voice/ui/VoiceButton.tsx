import { Mic } from 'lucide-react';
import type { Ref } from 'react';

/**
 * The microphone of the composer (§7). Closed, it opens voice; while the consent card shows, it closes the card;
 * open, it starts listening, and while listening it ends the turn.
 */
export function VoiceButton({
  ref,
  label,
  asking,
  listening,
  onPress,
}: {
  ref: Ref<HTMLButtonElement>;
  label: string;
  asking: boolean;
  listening: boolean;
  onPress: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="voice-mic"
      aria-label={label}
      title={label}
      aria-expanded={asking}
      data-listening={listening ? '' : undefined}
      onClick={onPress}
    >
      <Mic aria-hidden="true" size={20} />
    </button>
  );
}

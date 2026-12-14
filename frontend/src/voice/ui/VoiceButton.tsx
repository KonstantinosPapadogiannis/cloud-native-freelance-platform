import { Mic } from 'lucide-react';
import type { Ref } from 'react';
import { UI } from '../strings';

/** Opens voice, from the composer. While the consent card shows, it closes the card. */
export function VoiceButton({ ref, asking, onPress }: { ref: Ref<HTMLButtonElement>; asking: boolean; onPress: () => void }) {
  return (
    <button
      ref={ref}
      type="button"
      className="voice-mic"
      aria-label={UI.open}
      title={UI.open}
      aria-expanded={asking}
      onClick={onPress}
    >
      <Mic aria-hidden="true" size={20} />
    </button>
  );
}

import { useEffect, useId, useRef } from 'react';
import { UI } from '../strings';

/** Asked once per user, in the place of the bar and never over the messages (§7). */
export function VoiceConsent({
  onMicrophone,
  onListenOnly,
  onDecline,
}: {
  /** Absent while there is no microphone to open: the choice is then not offered. */
  onMicrophone?: () => void;
  onListenOnly: () => void;
  onDecline: () => void;
}) {
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => card.current?.focus({ preventScroll: true }), []);

  return (
    <div className="voice-dock">
      <div
        ref={card}
        role="group"
        tabIndex={-1}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        className="voice-consent"
      >
        <h3 id={`${id}-title`}>{UI.consentTitle}</h3>
        <p id={`${id}-text`}>{UI.consentText}</p>
        <div className="voice-choices">
          {onMicrophone && (
            <button type="button" className="voice-pill" data-main="" onClick={onMicrophone}>
              {UI.microphone}
            </button>
          )}
          <button type="button" className="voice-pill" data-main={onMicrophone ? undefined : ''} onClick={onListenOnly}>
            {UI.listenOnly}
          </button>
          <button type="button" className="voice-link" onClick={onDecline}>
            {UI.notNow}
          </button>
        </div>
      </div>
    </div>
  );
}

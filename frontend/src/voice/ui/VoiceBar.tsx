import { ArrowDown, Square, Volume2, VolumeX } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { UI } from '../strings';

export type VoiceBarProps = {
  line: string;
  /** The microphone is open: a small lime dot before `line`, for the eye only. */
  listening: boolean;
  /** `line` is a failure: it gets the outline, and «Μόνο κείμενο» becomes the way to go on. */
  failed: boolean;
  speaker: boolean;
  onSpeaker: () => void;
  /** Absent when nothing can be interrupted. */
  onInterrupt?: () => void;
  /** While listening: drops what was said. Takes the place of «Διακοπή». */
  onCancel?: () => void;
  /** For a failure that a press can fix. */
  onRetry?: () => void;
  onTextOnly: () => void;
  /** Present while the user has scrolled away from the line being said: brings the screen back to it. */
  onFollow?: () => void;
};

/** Sits between the messages and the composer while voice is open (§7). */
export function VoiceBar(props: VoiceBarProps) {
  const { line, listening, failed, speaker, onSpeaker, onInterrupt, onCancel, onRetry, onTextOnly, onFollow } = props;
  const bar = useRef<HTMLDivElement>(null);
  /** A button with focus can go away by itself, when the voice ends: focus would be lost, and Esc with it. */
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (focused.current && !bar.current?.contains(document.activeElement)) {
      bar.current?.querySelector('button')?.focus({ preventScroll: true });
    }
  });

  return (
    <div className="voice-dock">
      <div
        ref={bar}
        className="voice-bar"
        data-failed={failed ? '' : undefined}
        data-voice-open=""
        onFocus={() => (focused.current = true)}
        onBlur={() => (focused.current = false)}
      >
        {!failed && onFollow && (
          <button type="button" className="voice-follow" onClick={onFollow}>
            <ArrowDown aria-hidden="true" size={15} />
            {UI.follow}
          </button>
        )}
        <p className="voice-line">
          {listening && <span className="voice-dot" aria-hidden="true" />}
          {line}
        </p>
        <div className="voice-actions">
          <div className="voice-buttons">
            {failed && onRetry && (
              <button type="button" className="voice-pill" onClick={onRetry}>
                {UI.retry}
              </button>
            )}
            {failed && !onRetry && (
              <button type="button" className="voice-pill" data-main="" onClick={onTextOnly}>
                {UI.textOnly}
              </button>
            )}
            {!failed && onCancel && (
              <button type="button" className="voice-pill" onClick={onCancel}>
                {UI.cancel}
              </button>
            )}
            {!failed && !onCancel && onInterrupt && (
              <button type="button" className="voice-pill" onClick={onInterrupt}>
                <Square aria-hidden="true" size={11} fill="currentColor" />
                {UI.interrupt}
              </button>
            )}
            {!failed && (
              <button
                type="button"
                className="voice-toggle"
                aria-pressed={speaker}
                aria-label={UI.speaker}
                title={UI.speaker}
                onClick={onSpeaker}
              >
                {speaker ? <Volume2 aria-hidden="true" size={18} /> : <VolumeX aria-hidden="true" size={18} />}
              </button>
            )}
          </div>
          {(!failed || onRetry) && (
            <button type="button" className="voice-link" onClick={onTextOnly}>
              {UI.textOnly}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

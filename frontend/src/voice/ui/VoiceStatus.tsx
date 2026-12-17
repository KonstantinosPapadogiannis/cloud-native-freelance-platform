import { useEffect, useState } from 'react';

const HOLD_MS = 300;

/** Tells a screen reader the state of the voice, once it has settled (§8). */
export function VoiceStatus({ text }: { text: string }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSaid(text), HOLD_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <p role="status" className="sr-only">
      {said}
    </p>
  );
}

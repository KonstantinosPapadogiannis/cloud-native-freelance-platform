import type { SpeakerErrorCode } from './tts/answerSpeaker';

/**
 * Every fixed phrase the voice layer says or shows (§6, §10). The voice never writes answers of its own:
 * anything about content comes from the assistant.
 */
export const SPEECH = {
  codeOnScreen: 'Ο κώδικας φαίνεται στην οθόνη.',
  tableOnScreen: 'Ο πίνακας φαίνεται στην οθόνη.',
  restOnScreen: 'Η υπόλοιπη απάντηση φαίνεται στην οθόνη.',
  sourcesOnScreen: 'Οι πηγές φαίνονται στην οθόνη.',
  notHeard: 'Δεν άκουσα κάτι. Πάτησε το μικρόφωνο και ξαναπροσπάθησε.',
  unsure: 'Δεν είμαι σίγουρος ότι σε άκουσα σωστά. Έλεγξε το κείμενο και πάτησε αποστολή.',
  confirmByButton: 'Για ασφάλεια, η επιβεβαίωση γίνεται μόνο με το κουμπί στην κάρτα.',
  cardIntro: 'Χρειάζεται επιβεβαίωση:',
  cardClose: 'Για να γίνει, πάτησε «Επιβεβαίωση» στην κάρτα.',
  cardCloseCheck: 'Έλεγξε τα στοιχεία στην κάρτα και πάτησε «Επιβεβαίωση» για να γίνει.',
  yes: 'ναι',
  no: 'όχι',
} as const;

/** What the voice bar, its buttons and the screen reader line say (§7, §8). */
export const UI = {
  open: 'Άνοιγμα φωνής',
  consentTitle: 'Φωνή στον βοηθό',
  // A change of meaning here needs a new CONSENT_VERSION (prefs.ts).
  consentText:
    'Για να ακούς τις απαντήσεις, το κείμενό τους στέλνεται στην ElevenLabs, που το κάνει ομιλία. ' +
    'Αν ανοίξεις και το μικρόφωνο, στέλνεται εκεί και η φωνή σου, για να γίνει κείμενο. ' +
    'Το ErgoHub δεν κρατά ηχογραφήσεις.',
  microphone: 'Ενεργοποίηση μικροφώνου',
  listenOnly: 'Μόνο ακρόαση απαντήσεων',
  notNow: 'Όχι τώρα',
  speaker: 'Ομιλία απαντήσεων',
  interrupt: 'Διακοπή',
  retry: 'Δοκίμασε ξανά',
  textOnly: 'Μόνο κείμενο',
  /** The microphone button while voice is open and waits. */
  speak: 'Μικρόφωνο',
  endSpeech: 'Τέλος ομιλίας',
  cancel: 'Ακύρωση',
  /** After the user scrolled away from the line being said. */
  follow: 'Ακολούθησε τη φωνή',
} as const;

/** The line of the bar for each state. */
export const LINES = {
  thinking: 'Ετοιμάζω την απάντηση.',
  speaking: 'Διέκοψέ με όποτε θες.',
  card: 'Η κάρτα περιμένει την απάντησή σου.',
  muted: 'Οι απαντήσεις έρχονται μόνο γραπτά.',
  interrupted: 'Η φωνή μένει ανοιχτή.',
  idle: 'Σειρά σου.',
  arming: 'Ανοίγει το μικρόφωνο.',
  listening: 'Σε ακούω.',
  transcribing: 'Μετατρέπω σε κείμενο.',
  micDenied: 'Χωρίς μικρόφωνο: γράφεις και ακούς τις απαντήσεις.',
} as const;

/** What a screen reader hears for each state; the silent ones have nothing new to say. */
export const ANNOUNCED = {
  thinking: 'Σκέφτομαι',
  speaking: 'Μιλάω',
  card: 'Χρειάζεται επιβεβαίωση',
  muted: 'Η ομιλία απαντήσεων είναι κλειστή',
  listening: 'Σε ακούω',
  transcribing: 'Μετατρέπω σε κείμενο',
} as const;

const DOWN = 'Η φωνή δεν είναι διαθέσιμη τώρα.';
/** The daily limit (§11): nothing is broken, and another try today would not help. */
const BUDGET = 'Έφτασες το όριο φωνής για σήμερα.';

/** The user does the same about most failures, so they read the same. */
export const FAILURES: Record<SpeakerErrorCode, string> = {
  VOICE_BAD_REQUEST: DOWN,
  VOICE_BUDGET: BUDGET,
  VOICE_QUOTA: DOWN,
  VOICE_UNAVAILABLE: DOWN,
  VOICE_TIMEOUT: DOWN,
  VOICE_NOT_ALLOWED: 'Η φωνή δεν είναι διαθέσιμη για τον λογαριασμό σου.',
  VOICE_RATE_LIMITED: 'Πολλές απαντήσεις μαζί. Η φωνή συνεχίζει στην επόμενη.',
  VOICE_BLOCKED: 'Ο browser σταμάτησε τον ήχο.',
};

/** What the bar says when speech could not become text (§4). The text box always stays the way on. */
const STT_FAILURES: Record<string, string> = {
  VOICE_RATE_LIMITED: 'Πολλά μηνύματα μαζί. Δοκίμασε ξανά σε λίγο.',
  VOICE_NOT_ALLOWED: FAILURES.VOICE_NOT_ALLOWED,
  VOICE_BUDGET: BUDGET,
  MIC_UNAVAILABLE: 'Δεν βρέθηκε μικρόφωνο που να δουλεύει.',
};

export const sttFailure = (code: string) =>
  STT_FAILURES[code] ?? 'Δεν μπορώ να σε ακούσω τώρα. Δοκίμασε ξανά ή γράψε το μήνυμά σου.';

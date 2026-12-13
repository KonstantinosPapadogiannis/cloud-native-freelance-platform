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

// Visual identity of every client with a listing: colours, typeface and mark. All businesses are fictional.
const { icon } = require('./kit.cjs')

// Marks drawn on a 100x100 canvas; `c` is the main colour, `a` the accent.
const MARKS = {
  alesto: (c, a) => `<ellipse cx="50" cy="50" rx="27" ry="37" transform="rotate(38 50 50)" fill="${c}"/><path d="M73 22C52 31 66 48 50 52S39 66 27 78" fill="none" stroke="var(--mark-bg)" stroke-width="7" stroke-linecap="round"/><circle cx="82" cy="76" r="7" fill="${a}"/>`,
  kyma: (c, a) => `<path d="M52 10C75 28 80 48 78 62H52Z" fill="${c}"/><path d="M45 26C31 38 24 50 22 62H45Z" fill="${c}" opacity=".72"/><path d="M12 74q10-9 19 0t19 0 19 0 19 0" fill="none" stroke="${a}" stroke-width="7" stroke-linecap="round"/><path d="M24 88q9-8 17 0t17 0 17 0" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round" opacity=".7"/>`,
  petrino: (c, a) => `<circle cx="50" cy="26" r="12" fill="${a}"/><path d="M8 82C12 52 29 40 50 40s38 12 42 42H74c-3-18-11-27-24-27S29 64 26 82Z" fill="${c}"/><path d="M20 66l10 7M34 49l6 12M50 41v13M66 49l-6 12M80 66l-10 7" stroke="var(--mark-bg)" stroke-width="3" stroke-linecap="round"/>`,
  methodos: (c, a) => `<path d="M14 78V28l36 26 36-26v50" fill="none" stroke="${c}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/><path d="M50 54v28" stroke="${a}" stroke-width="11" stroke-linecap="round"/><circle cx="50" cy="24" r="8" fill="${a}"/>`,
  thymari: (c, a) => `<path d="M50 8l36 21v42L50 92 14 71V29Z" fill="none" stroke="${c}" stroke-width="7" stroke-linejoin="round"/><path d="M50 75V34" stroke="${c}" stroke-width="5" stroke-linecap="round"/>${[[41, 62, -40], [59, 62, 40], [41, 49, -40], [59, 49, 40]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="10" transform="rotate(${r} ${x} ${y})" fill="${c}"/>`).join('')}${[[50, 28], [43, 33], [57, 33]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${a}"/>`).join('')}`,
  orizon: (c, a) => `<path d="M22 56a28 28 0 0 1 56 0Z" fill="${a}"/><path d="M10 67h80M22 78h56M36 89h28" stroke="${c}" stroke-width="6.5" stroke-linecap="round"/>`,
  kinisi: (c, a) => `<circle cx="64" cy="20" r="11" fill="${a}"/><path d="M20 40c18-8 34-4 40 8s2 28-16 40" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round"/><path d="M56 48l26 8M40 60L18 70" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`,
  grammi: (c, a) => `<path d="M16 84V40L50 16l34 24v44" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="miter"/><path d="M50 84V54h34" fill="none" stroke="${c}" stroke-width="5"/><path d="M6 84h88" stroke="${a}" stroke-width="7"/>`,
}

const brand = (trade, city, font, weight, upper, colors, extra = {}) => ({ trade, city, font, weight, upper, ...colors, ...extra })
const colors = (bg, ink, sub, panel, accent, deep) => ({ bg, ink, sub, panel, accent, deep })

// Keys are usernames of the seeded clients.
const BRANDS = {
  panagiotis_karras: brand('Συνεργείο αυτοκινήτων', 'Περιστέρι', 'Sofia Sans Extra Condensed', 900, true, colors('#26272A', '#FFFFFF', '#FFD60A', '#3A3C41', '#FFD60A', '#17181A'), { glyph: 'Wrench', max: 210 }),
  eleni_anagnostopoulou: brand('Οδοντιατρείο', 'Πάτρα', 'Manrope', 800, true, colors('#EBF6F2', '#12403A', '#1F5A52', '#C7E7DC', '#168F78', '#12403A'), { glyph: 'Stethoscope' }),
  despoina_tsolakidou: brand('Γυμναστήριο', 'Θεσσαλονίκη', 'Fira Sans Extra Condensed', 900, true, colors('#060606', '#CCFF00', '#F4F4F4', '#1A1C10', '#CCFF00', '#111206'), { glyph: 'Dumbbell', max: 210, italic: true }),
  dimitris_lymperopoulos: brand('Αγροτικός συνεταιρισμός', 'Καλαμάτα', 'Literata', 700, false, colors('#2E3319', '#F4EFDD', '#DCD5B6', '#4B542B', '#C9A227', '#232712'), { glyph: 'Leaf' }),
  vasiliki_zarkada: brand('Λογιστικό γραφείο', 'Λάρισα', 'Inter Tight', 800, true, colors('#F6F4EE', '#0B2F80', '#1B2747', '#DDE3F3', '#E4572E', '#0B2F80'), { glyph: 'Calculator' }),
  christos_gkogkos: brand('Διαγνωστικό κέντρο', 'Ιωάννινα', 'Geologica', 700, true, colors('#EDEFF8', '#201F5F', '#34337A', '#D4D8F0', '#5757D6', '#201F5F'), { glyph: 'Activity' }),
  nikos_karagiannis: brand('Φαρμακείο', 'Βόλος', 'Commissioner', 800, true, colors('#F7F3E6', '#1B5A3B', '#C74F2C', '#DFE9D2', '#1B5A3B', '#123F29'), { glyph: 'Pill' }),
  alesto_kafekopteio: brand('Καφεκοπτείο Αλεστό', 'Πάτρα', 'Brygada 1918', 700, false, colors('#2B1A12', '#F5E6CC', '#EDBB7C', '#4C2F1F', '#E4572E', '#1D110B'), { mark: 'alesto', logo: ['#2B1A12', '#E9C9A0', '#E4572E'] }),
  kyma_sailing: brand('Κύμα Sailing', 'Λευκάδα', 'Comfortaa', 700, false, colors('#0B3C5D', '#FFFFFF', '#A8DEEA', '#135A85', '#FF6B4A', '#072B43'), { mark: 'kyma', logo: ['#0B3C5D', '#FFFFFF', '#FF6B4A'], max: 140 }),
  petrino_xenonas: brand('Ξενώνας Πέτρινο', 'Ζαγόρι', 'Alegreya', 800, false, colors('#EAE2D3', '#2F3A35', '#8C3E1F', '#CCBDA2', '#B5562F', '#2F3A35'), { mark: 'petrino', logo: ['#E9E1D2', '#2F3A35', '#B5562F'] }),
  methodos_frontistirio: brand('Φροντιστήριο Μέθοδος', 'Λάρισα', 'Ubuntu', 700, false, colors('#232A6B', '#FFFFFF', '#FFD23F', '#323D94', '#FFD23F', '#191F52'), { mark: 'methodos', logo: ['#232A6B', '#FFFFFF', '#FFD23F'] }),
  thymari_meli: brand('Μελισσοκομία Θυμάρι', 'Σητεία', 'Piazzolla', 800, false, colors('#F3B434', '#2A1F0C', '#3F2E0E', '#E0950F', '#6B4A8C', '#2A1F0C'), { mark: 'thymari', logo: ['#F3B434', '#2A1F0C', '#6B4A8C'] }),
  orizon_metaforiki: brand('Ορίζων Μεταφορική', 'Θεσσαλονίκη', 'Fira Sans Condensed', 800, true, colors('#101A2B', '#FFFFFF', '#FF9D55', '#1D2E4B', '#FF7A1A', '#0A111D'), { mark: 'orizon', logo: ['#101A2B', '#FFFFFF', '#FF7A1A'] }),
  kinisi_physio: brand('Κίνηση Φυσικοθεραπεία', 'Χαλάνδρι', 'M PLUS Rounded 1c', 800, false, colors('#0F6E66', '#FFFFFF', '#C2EDE0', '#0A544E', '#F4A261', '#094641'), { mark: 'kinisi', logo: ['#0F6E66', '#FFFFFF', '#F4A261'] }),
  grammi_arxitektones: brand('Γραμμή Αρχιτέκτονες', 'Αθήνα', 'Jura', 700, true, colors('#F3F2ED', '#151515', '#3C3C3C', '#DEDBD1', '#D7372F', '#151515'), { mark: 'grammi', logo: ['#F3F2ED', '#151515', '#D7372F'] }),
}

/** The mark of a business as an inline SVG; base clients use an icon of their trade. */
function mark(b, size, main, accent, background) {
  if (!b.mark) return icon(b.glyph, size, accent, 2)
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" style="--mark-bg:${background};display:block;flex:none">${MARKS[b.mark](main, accent)}</svg>`
}

module.exports = { BRANDS, mark }

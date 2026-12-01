// The 51 job posters of the demo history: one composition per listing, showing the thing that is asked for.
const k = require('./kit.cjs')
const art = require('./art.cjs')
const { BRANDS, mark } = require('./brands.cjs')

const { icon, at, card, text, chip, button, dot, tile, row, table, browser, phone, svg, bars, lines, heatmap, donut, map, pin, qr, calendar, progress, toggle, check } = k

const muted = '#7A8499'
const rule = '#E8EBF1'
const green = '#1E9E6A'
const red = '#D64545'
const amber = '#E9A23B'
// Accent that stays readable on white.
const strong = (b) => ({ '#FFD60A': '#26272A', '#CCFF00': '#14150C', '#FFD23F': '#232A6B', '#F4A261': '#0F6E66', '#C9A227': '#4B542B' })[b.accent] || b.accent

const pad = (inner, p = 28) => `<div style="padding:${p}px">${inner}</div>`
const heading = (title, sub, size = 26) => `<div>${text(title, size, 800)}${sub ? text(sub, 17, 500, muted, 'margin-top:4px') : ''}</div>`
const item = (lead, title, sub, trail = '', extra = '') =>
  row(`${lead}<div style="flex:1;min-width:0;margin-left:14px">${text(title, 19, 700)}${sub ? text(sub, 15, 500, muted) : ''}</div>${trail}`, `padding:13px 0;border-bottom:1.5px solid ${rule};${extra}`)
const toast = (x, y, w, lead, title, sub) =>
  card(x, y, w, 92, row(`${lead}<div style="margin-left:14px">${text(title, 19, 800)}${text(sub, 15, 500, muted)}</div>`, 'height:92px;padding:0 20px'))
const kpi = (x, y, w, h, label, value, color = '#172033', sub = '') =>
  card(x, y, w, h, pad(text(label, 15, 600, muted) + text(value, 38, 800, color, 'margin-top:2px') + (sub ? text(sub, 14, 600, green) : ''), 20))
const wire = (w, h, extra = '') => `<div style="width:${w}px;height:${h}px;border-radius:8px;background:#D9DDE6;${extra}"></div>`

const SCENES = {
  h01: (b) => card(10, 50, 640, 520, map(640, 520, { seed: 3, route: [[0.14, 0.2], [0.34, 0.38], [0.47, 0.34], [0.66, 0.6], [0.84, 0.52]], color: b.accent })) +
    pin(235, 248, 'Truck', b.deep) + pin(496, 190, 'Truck', '#5D6B85', 44) + pin(150, 380, 'Truck', '#5D6B85', 44) +
    chip(`${dot(10, green)}22 φορτηγά σε κίνηση`, '#fff', '#172033', 18, 'position:absolute;left:36px;top:76px;box-shadow:0 10px 24px rgba(0,0,0,.18)') +
    card(190, 450, 450, 180, pad(row(`${text('Αποστολή TH-2291', 22, 800)}<span style="flex:1"></span>${chip('Καθ’ οδόν', '#FFEBD9', '#B25400', 15)}`) + text('Θεσσαλονίκη προς Λάρισα', 16, 500, muted, 'margin:4px 0 14px') + progress(394, 0.64, b.accent) + row(`<span>Αναχώρηση 11:20</span><span style="flex:1"></span><b>Άφιξη 14:35</b>`, 'font-size:16px;margin-top:12px'), 26)),

  h02: (b) => browser(0, 60, 660, 500, 'pyli.methodos.example', pad(row(`${tile('GraduationCap', b.deep, b.accent)}<div style="margin-left:14px">${heading('Μαρία Κ.', 'Β΄ Λυκείου, θετικές σπουδές', 23)}</div><span style="flex:1"></span>${chip('Β΄ τετράμηνο', '#EEF0FB', b.deep, 15)}`, 'margin-bottom:24px') +
    table(['Μάθημα', 'Βαθμός', 'Απουσίες'], [['Μαθηματικά', '<b>18,4</b>', '1'], ['Φυσική', '<b>16,8</b>', '0'], ['Χημεία', '<b>17,2</b>', '2'], ['Έκθεση', '<b>15,9</b>', '1'], ['Πληροφορική', '<b>19,1</b>', '0']], [3, 1, 1], { size: 18, pad: 12 }), 30)) +
    toast(290, 520, 360, tile('Bell', b.accent, b.deep), 'Διαγώνισμα Φυσικής', 'Πέμπτη στις 17:00, αίθουσα 2'),

  h03: (b) => {
    const list = (name, glyph, rows) => pad(row(`${tile(glyph, '#FFF1CF', '#8A5B00', 42)}<b style="font-size:22px;margin-left:12px">${name}</b>`, 'margin-bottom:8px') +
      rows.map(([n, q]) => row(`<span>${n}</span><span style="flex:1"></span><b style="font-size:22px">${q}</b>`, `font-size:17px;padding:15px 0;border-bottom:1.5px solid ${rule}`)).join(''), 22)
    const stock = [['Θυμαρίσιο 450 g', 128], ['Πευκόμελο 450 g', 64], ['Ανθόμελο 950 g', 37], ['Κηρήθρα', 12]]
    return card(0, 90, 290, 372, list('E-shop', 'ShoppingBag', stock)) + card(370, 90, 290, 372, list('Αποθήκη', 'Warehouse', stock)) +
      at(288, 222, 84, 84, `<div style="width:84px;height:84px;border-radius:50%;background:${b.accent};display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 6px ${b.bg}">${icon('RefreshCw', 40, '#fff', 2.4)}</div>`) +
      toast(150, 498, 360, check(green, 44), 'Απόθεμα συμφωνεί', 'Τελευταίος συγχρονισμός πριν 2 λεπτά')
  },

  h04: (b) => card(30, 40, 600, 520, pad(row(`${tile('MoonStar', b.deep, '#fff', 56)}<div style="margin-left:16px">${heading('Νυχτερινή αποστολή', 'Αποτελέσματα προς συνεργαζόμενους γιατρούς')}</div>`) +
    text('02:00', 86, 800, b.accent, "font-family:'Geologica';margin:14px 0 6px") +
    [['Παθολογικό ιατρείο Λιόντου', '14 αποτελέσματα'], ['Καρδιολογικό ιατρείο Φωτίου', '9 αποτελέσματα'], ['Ενδοκρινολόγος Δ. Μήτση', '11 αποτελέσματα']].map(([n, s]) => item(tile('FileLock2', '#EDEEFB', b.accent, 44, 11), n, s, check(green))).join(''), 34)) +
    chip(`${icon('ShieldCheck', 20, '#fff')}Κρυπτογραφημένα, με απόδειξη παραλαβής`, b.deep, '#fff', 18, 'position:absolute;left:90px;top:584px'),

  h05: (b) => card(20, 30, 620, 82, row(`${icon('Search', 28, muted)}<span style="font-size:23px;margin-left:16px">Κηφισιά, κατοικία, 2019</span><span style="flex:1"></span>${chip('38 μελέτες', '#F6E1DF', b.accent, 16)}`, 'height:82px;padding:0 28px')) +
    [['Κηφισιά, 2019', 'Κατοικία'], ['Ψυχικό, 2016', 'Ανακαίνιση'], ['Μαρούσι, 2021', 'Γραφεία'], ['Πεντέλη, 2014', 'Κατοικία']].map(([n, t], i) =>
      card(20 + (i % 2) * 320, 140 + Math.floor(i / 2) * 250, 300, 230, art.floorplan(300, 160, 4 + i * 7) + pad(text(n, 19, 700) + text(t, 14, 500, muted), 12))).join(''),

  h06: (b) => browser(0, 40, 660, 580, 'petrino-zagori.example', art.mountains(660, 258) +
    `<div style="position:absolute;left:24px;top:210px">${chip('Ελληνικά', b.deep, '#fff', 15)} ${chip('English', '#fff', b.deep, 15)}</div>` +
    at(24, 280, 340, 250, row(`<b style="font-size:19px">Ιούνιος</b><span style="flex:1"></span>${icon('ChevronLeft', 20, muted)}${icon('ChevronRight', 20, muted)}`, 'margin-bottom:8px') + calendar(340, { first: 1, days: 28, marked: [12, 13, 14], soft: [5, 6, 20, 21, 27], accent: b.accent, tint: '#F0E4D6', size: 15, cellH: 30 })) +
    at(396, 288, 240, 220, text('Δωμάτιο Βίκος', 22, 800) + text('2 άτομα, τζάκι, θέα', 16, 500, muted, 'margin:4px 0 16px') + text('78 € <span style="font-size:16px;color:#7A8499;font-weight:500">/ βραδιά</span>', 34, 800, '#2F3A35', 'margin-bottom:18px') + button('Κράτηση', b.accent, '#fff', 20))),

  h07: (b) => browser(0, 40, 660, 580, 'alesto.example/kafes', pad(heading('Φρεσκοκαβουρδισμένος', 'Διάλεξε ποικιλία και άλεση') +
    row([['Αιθιοπία', '#8E3B2A', 'γιασεμί, περγαμόντο'], ['Βραζιλία', '#2F4A3A', 'σοκολάτα, καρύδι'], ['Κολομβία', '#27415E', 'καραμέλα, κεράσι']].map(([o, c, n]) => `<div style="background:#F7F0E6;border-radius:16px;padding:12px 0 4px;width:188px;display:flex;justify-content:center">${art.bag(b, 128, o, c, n)}</div>`).join(''), 'justify-content:space-between;margin:20px 0') +
    row(['Φίλτρου', 'Espresso', 'Ελληνικός', 'Σε κόκκο'].map((g, i) => chip(g, i === 1 ? '#2B1A12' : '#F1EBE3', i === 1 ? '#fff' : '#2B1A12', 17)).join(''), 'gap:10px') +
    row(`${toggle(true, b.accent)}<div style="margin-left:14px">${text('Παράδοση κάθε μήνα', 19, 700)}${text('Ακύρωση με ένα κλικ', 14, 500, muted)}</div><span style="flex:1"></span><div style="width:180px">${button('Στο καλάθι', b.accent, '#fff', 19)}</div>`, 'margin-top:20px'), 28)),

  h08: (b) => phone(310, 10, 340, 650, pad(heading('Κλείστε service', 'Συνεργείο στο Περιστέρι', 24) +
    row(['Λάδια', 'Φρένα', 'ΚΤΕΟ'].map((s, i) => chip(s, i === 0 ? '#26272A' : '#F0F1F3', i === 0 ? '#FFD60A' : '#26272A', 15)).join(''), 'gap:8px;margin:16px 0') +
    calendar(268, { first: 1, days: 28, marked: [17], soft: [18, 19, 23, 24], accent: '#26272A', tint: '#FFF2B8', size: 14, cellH: 31 }) +
    row(['08:30', '10:00', '12:30'].map((t, i) => `<div style="flex:1;text-align:center;padding:11px 0;border-radius:12px;font-size:17px;font-weight:700;${i === 1 ? 'background:#FFD60A' : 'border:2px solid #E3E5EA'}">${t}</div>`).join(''), 'gap:8px;margin:18px 0 16px') +
    button('Επιβεβαίωση', '#26272A', '#fff', 19), 24)) +
    toast(0, 280, 292, tile('Car', '#FFD60A', '#26272A'), 'Τρίτη 17, 10:00', 'Το ραντεβού κλείστηκε'),

  h09: (b) => browser(0, 40, 660, 580, 'grammi.example/erga', pad(row(`<b style="font-family:'Jura';font-size:26px">ΓΡΑΜΜΗ</b><span style="flex:1"></span>${['Κατοικίες', 'Γραφεία', 'Εκπαίδευση'].map((c, i) => chip(c, i === 0 ? '#151515' : '#F0EEE8', i === 0 ? '#fff' : '#151515', 15)).join(' ')}`, 'gap:6px;margin-bottom:20px') +
    `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">${['Κατοικία στο Ψυχικό', 'Διατηρητέο στην Πλάκα', 'Γραφεία στο Μαρούσι', 'Πολυώροφο στον Πειραιά'].map((n, i) => `<div>${art.building(294, 176, i)}<div style="font-size:16px;font-weight:700;margin-top:8px">${n}</div></div>`).join('')}</div>`, 28)),

  h10: (b) => browser(0, 40, 660, 580, 'kinisi-physio.example', art.figure(660, 210) + pad(row(['Υπηρεσίες', 'Ομάδα', 'Ωράριο', 'Χάρτης', 'Επικοινωνία'].map((t, i) => `<span style="padding-bottom:6px;border-bottom:3px solid ${i === 0 ? b.accent : 'transparent'}">${t}</span>`).join(''), 'justify-content:space-between;font-size:17px;font-weight:700') +
    row([['Activity', 'Αποκατάσταση'], ['Hand', 'Μάλαξη'], ['PersonStanding', 'Στάση σώματος']].map(([g, t]) => `<div style="flex:1;border:2px solid ${rule};border-radius:16px;padding:16px">${tile(g, '#E1F3EE', b.bg, 46)}<div style="font-size:17px;font-weight:700;margin-top:12px">${t}</div></div>`).join(''), 'gap:12px;margin:20px 0 16px') +
    row(`${icon('Clock', 20, b.bg)}<span style="margin-left:10px">Δευτέρα έως Παρασκευή, 09:00 με 21:00</span>`, 'font-size:17px'), 28)),

  h11: (b) => ['Ζητάμε φόρτωση Τρίτη', '12 παλέτες προς Βέροια', 'Παραλαβή από Σίνδο'].map((s, i) =>
    card(0 + i * 18, 30 + i * 112, 330, 98, row(`${tile('Mail', '#FFEBD9', '#B25400', 46)}<div style="margin-left:14px">${text(s, 18, 700)}${text(['Παραγγελία πελάτη', 'Αποθήκη Κιλκίς', 'Σήμερα 08:14'][i], 14, 500, muted)}</div>`, 'height:98px;padding:0 18px'))).join('') +
    at(352, 330, 96, 96, `<div style="width:96px;height:96px;border-radius:28px;background:${b.accent};display:flex;align-items:center;justify-content:center;box-shadow:0 18px 36px rgba(0,0,0,.35)">${icon('Sparkles', 46, '#fff')}</div>`) +
    card(250, 410, 410, 240, map(410, 120, { seed: 9, route: [[0.1, 0.7], [0.35, 0.35], [0.62, 0.62], [0.9, 0.28]], color: b.accent }) + pad(text('Πρόταση δρομολογίου', 20, 800) + text('Σίνδος, Βέροια, Κοζάνη', 16, 500, muted, 'margin:3px 0 8px') + row(`<b>3 στάσεις, 214 χλμ.</b><span style="flex:1"></span>${chip('Προς έγκριση', '#FFEBD9', '#B25400', 14)}`, 'font-size:16px'), 18)),

  h12: (b) => card(0, 50, 320, 300, pad(row(`${tile('ShoppingCart', '#FFF1CF', '#8A5B00')}<div style="margin-left:12px">${heading('Παραγγελία #1048', 'από το e-shop', 20)}</div>`, 'margin-bottom:10px') +
    [['2 × Θυμαρίσιο', '19,80 €'], ['1 × Πευκόμελο', '8,50 €'], ['Μεταφορικά', '3,50 €']].map(([n, p]) => row(`<span>${n}</span><span style="flex:1"></span><b>${p}</b>`, `font-size:17px;padding:13px 0;border-bottom:1.5px solid ${rule}`)).join('') + row('<b>Σύνολο</b><span style="flex:1"></span><b style="font-size:24px">31,80 €</b>', 'font-size:18px;margin-top:14px'), 24)) +
    card(300, 210, 360, 400, pad(text('Απόδειξη λιανικής', 23, 800) + text('Σειρά Α, αριθμός 1048', 15, 500, muted, 'margin:4px 0 18px') + [260, 300, 220, 280].map((w) => wire(w, 12, 'margin-bottom:13px')).join('') +
    `<div style="margin-top:18px;padding:18px;border-radius:16px;background:#E5F5EC">${row(`${check(green, 38)}<b style="font-size:19px;margin-left:12px;color:#12603F">Διαβιβάστηκε στο myDATA</b>`)}${text('ΜΑΡΚ 400009812374651', 16, 600, '#12603F', 'margin-top:10px')}</div>`, 30)),

  h13: (b) => phone(40, 10, 340, 650, pad(row(`${tile('MessageCircle', b.deep, b.accent, 42)}<div style="margin-left:12px">${heading('Φροντιστήριο Μέθοδος', '', 17)}</div>`, 'margin-bottom:22px') +
    `<div style="background:#F0F1F8;border-radius:20px 20px 20px 6px;padding:18px;font-size:17px;line-height:1.5">Καλησπέρα σας. Σας θυμίζουμε ότι η δόση Δεκεμβρίου του Νίκου λήγει την Παρασκευή. Αν την έχετε ήδη εξοφλήσει, αγνοήστε το μήνυμα. Ευχαριστούμε!</div>` +
    `<div style="margin:16px 0 0 70px;background:${b.deep};color:#fff;border-radius:20px 20px 6px 20px;padding:15px 18px;font-size:17px">Ευχαριστώ για την υπενθύμιση, θα περάσω αύριο.</div>`, 22), {}) +
    card(350, 200, 310, 270, pad(text('Πρόγραμμα αποστολών', 20, 800, undefined, 'margin-bottom:8px') + [['5 ημέρες πριν', true], ['2 ημέρες πριν', true], ['Την ημέρα λήξης', false]].map(([t, on]) => row(`<span>${t}</span><span style="flex:1"></span>${toggle(on, green)}`, `font-size:17px;padding:14px 0;border-bottom:1.5px solid ${rule}`)).join(''), 24)) +
    toast(320, 496, 330, tile('CalendarClock', b.accent, b.deep), '37 υπενθυμίσεις', 'προγραμματισμένες για αύριο'),

  h14: (b) => ['Προμηθευτής Α', 'Προμηθευτής Β', 'Προμηθευτής Γ'].map((n, i) => card(10 + i * 218, 40, 204, 106, pad(row(`${icon('FileSpreadsheet', 30, '#1B7A45')}<b style="font-size:17px;margin-left:10px">${n}</b>`) + text('τιμοκατάλογος.xlsx', 14, 500, muted, 'margin-top:8px'), 18))).join('') +
    card(10, 180, 640, 440, pad(row(`${heading('Ενημέρωση τιμών', '214 προϊόντα αναγνωρίστηκαν', 24)}<span style="flex:1"></span>${chip(`${icon('Check', 17, '#fff')}Εφαρμογή`, b.accent, '#fff', 17)}`, 'margin-bottom:22px') +
      table(['Προϊόν', 'Πριν', 'Τώρα', ''], [['Αντηλιακό SPF50', '14,90 €', '<b>15,40 €</b>', chip('+3%', '#FDEBD8', '#A55A00', 14)], ['Βιταμίνη D3', '8,20 €', '<b>7,95 €</b>', chip('−3%', '#E2F4EA', '#12603F', 14)], ['Κρέμα ενυδάτωσης', '17,50 €', '<b>17,50 €</b>', chip('ίδια', '#EEF0F4', '#5B6477', 14)], ['Σιρόπι λαιμού', '6,70 €', '<b>7,10 €</b>', chip('+6%', '#FDEBD8', '#A55A00', 14)], ['Θερμόμετρο', '11,00 €', '<b>10,45 €</b>', chip('−5%', '#E2F4EA', '#12603F', 14)]], [2.6, 1.1, 1.1, 0.9]), 30)),

  h15: (b) => phone(150, 6, 350, 654, art.seaScene(326, 190) + pad(heading('Μεγανήσι και σπηλιές', 'Αναχώρηση από Νυδρί, 7 ώρες', 22) +
    row(['Σάβ 14', 'Κυρ 15', 'Δευ 16'].map((d, i) => chip(d, i === 1 ? b.bg : '#EEF3F5', i === 1 ? '#fff' : b.bg, 16)).join(''), 'gap:8px;margin:16px 0') +
    row(`<b style="font-size:18px">Θέσεις</b><span style="flex:1"></span>${tile('Minus', '#EEF3F5', b.bg, 40)}<b style="font-size:24px;margin:0 18px">2</b>${tile('Plus', b.bg, '#fff', 40)}`, `padding:12px 0;border-top:1.5px solid ${rule}`) +
    row(`<span style="color:${muted}">Σύνολο</span><span style="flex:1"></span><b style="font-size:28px">90 €</b>`, 'margin:6px 0 14px') + button('Κράτηση 2 θέσεων', b.accent, '#fff', 19), 22), { bg: '#fff' }) +
    toast(370, 130, 290, tile('Sailboat', b.accent, '#fff'), '6 θέσεις ακόμα', 'για την Κυριακή'),

  h16: () => ['Πρόγραμμα', 'Κράτηση', 'Λίστα αναμονής'].map((name, i) => {
    const bodies = [
      Array.from({ length: 5 }, () => row(`${wire(40, 40)}<div style="margin-left:10px">${wire(90, 11, 'margin-bottom:8px')}${wire(60, 9)}</div>`, 'border:2px solid #D9DDE6;border-radius:12px;padding:10px;margin-bottom:10px')).join(''),
      wire(166, 110, 'margin-bottom:14px') + wire(130, 13, 'margin-bottom:10px') + wire(90, 10, 'margin-bottom:22px') + row(wire(50, 34) + wire(50, 34) + wire(50, 34), 'gap:8px;margin-bottom:30px') + wire(166, 90, 'margin-bottom:22px') + `<div style="height:48px;border-radius:12px;background:#14150C"></div>`,
      Array.from({ length: 4 }, (_, n) => row(`<b style="width:28px;font-size:18px;color:#8A93A6">${n + 1}</b>${wire(38, 38, 'border-radius:50%')}<div style="margin-left:10px">${wire(80, 11, 'margin-bottom:8px')}${wire(50, 9)}</div>`, 'padding:13px 0;border-bottom:2px solid #E6E8EE')).join('') + wire(166, 46, 'margin-top:26px'),
    ]
    return phone(8 + i * 222, i === 1 ? 50 : 100, 206, 470, pad(wire(100, 15, 'background:#9AA2B2;margin-bottom:16px') + bodies[i], 8)) + at(8 + i * 222, i === 1 ? 536 : 586, 206, 40, `<div style="text-align:center;font-size:19px;font-weight:700;color:#F4F4F4">${name}</div>`)
  }).join(''),

  h17: (b) => card(10, 40, 640, 580, pad(row(`<div style="font-family:'Ubuntu';font-weight:700;font-size:112px;line-height:1;color:${b.deep}">Αα</div><div style="margin-left:26px">${heading('Ubuntu', 'Τίτλοι 32 px, κείμενο 17 px', 28)}${text('Αβγδεζηθικλμνξοπρστυφχψω', 17, 500, undefined, 'margin-top:10px')}</div>`, 'margin-bottom:22px') +
    row([b.deep, '#323D94', '#6C77D9', '#FFD23F', '#F5F6FF', '#1E9E6A'].map((c) => `<div style="flex:1"><div style="height:74px;border-radius:14px;background:${c};box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)"></div>${text(c, 12, 600, muted, 'margin-top:7px')}</div>`).join(''), 'gap:10px;margin-bottom:24px') +
    row(`<div style="width:190px">${button('Αποθήκευση', b.deep, '#fff', 18)}</div><div style="width:150px;margin-left:12px">${button('Άκυρο', '#EEF0FB', b.deep, 18)}</div><span style="flex:1"></span>${toggle(true, b.deep)}`, 'margin-bottom:20px') +
    text('Όνομα μαθητή', 15, 700, undefined, 'margin-bottom:7px') + `<div style="border:2.5px solid ${b.deep};border-radius:12px;padding:13px 16px;font-size:18px">Νίκος Παπαδόπουλος</div>` +
    row(chip('Παρών', '#E2F4EA', '#12603F', 16) + chip('Απών', '#FBE3E3', '#9C2B2B', 16) + chip('Καθυστέρηση', '#FDF0D5', '#8A5B00', 16) + chip('Νέα ανακοίνωση', '#EEF0FB', b.deep, 16), 'gap:10px;margin-top:22px'), 34)),

  h18: (b) => phone(150, 4, 350, 656, pad(heading('Ολοκλήρωση', 'Όλα σε μία οθόνη', 24) +
    item(`<div style="width:52px;height:64px;display:flex;justify-content:center;background:#F7F0E6;border-radius:10px">${art.bag(b, 38, 'Βραζιλία', '#2F4A3A', '')}</div>`, 'Βραζιλία 250 g', 'Άλεση espresso', '<b>8,90 €</b>') +
    item(`<div style="width:52px;height:64px;display:flex;justify-content:center;background:#F7F0E6;border-radius:10px">${art.bag(b, 38, 'Αιθιοπία', '#8E3B2A', '')}</div>`, 'Αιθιοπία 250 g', 'Σε κόκκο', '<b>9,50 €</b>') +
    item(tile('MapPin', '#F7F0E6', '#2B1A12', 44), 'Μαιζώνος 112', 'Πάτρα 262 22', icon('ChevronRight', 20, muted)) +
    item(tile('CreditCard', '#F7F0E6', '#2B1A12', 44), 'Κάρτα •••• 4210', 'Αποθηκευμένη', icon('ChevronRight', 20, muted)) +
    `<div style="margin-top:20px">${button(`Πληρωμή 18,40 €`, b.accent, '#fff', 21)}</div>`, 22)),

  h19: () => at(30, 190, 250, 300, svg(250, 300, `<rect x="10" y="10" width="230" height="270" rx="22" fill="#222426"/>${[0, 1, 2, 3].map((i) => `<rect x="${34 + i * 48}" y="38" width="40" height="190" rx="7" fill="#3A3D40"/><rect x="${44 + i * 48}" y="200" width="20" height="5" rx="2" fill="#777"/><circle cx="${54 + i * 48}" cy="56" r="5" fill="${i === 3 ? '#E9A23B' : '#38C172'}"/>`).join('')}<rect x="34" y="246" width="90" height="8" rx="4" fill="#55595D"/>`)) +
    at(280, 300, 130, 40, svg(130, 40, `<path d="M4 20h104" stroke="#D7372F" stroke-width="6" stroke-dasharray="12 10"/><path d="M104 6l22 14-22 14" fill="none" stroke="#D7372F" stroke-width="6"/>`)) +
    card(420, 220, 220, 200, `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:200px">${icon('CloudUpload', 92, '#151515', 1.4)}<b style="font-size:20px;margin-top:8px">1,8 TB</b>${text('δεύτερο αντίγραφο', 15, 500, muted)}</div>`) +
    toast(150, 530, 420, check(green, 46), 'Δοκιμή επαναφοράς: επιτυχής', 'Κυριακή 06:00, 312 αρχεία ελέγχου'),

  h20: (b) => card(0, 50, 660, 520, pad(row(`${heading('Υποδομή', '2 servers και η βάση', 25)}<span style="flex:1"></span>${chip(`${dot(10, '#35D083')}Σε λειτουργία`, '#14352A', '#7BE3AE', 16)}`) +
    row([['web-01', '38%', '#35D083'], ['api-01', '51%', '#35D083'], ['db-01', '94%', '#FF6B57']].map(([n, v, c]) => `<div style="flex:1;background:#18233A;border-radius:16px;padding:16px">${row(`${dot(10, c)}<span style="margin-left:8px;color:#9FB0CF">${n}</span>`, 'font-size:15px')}<div style="font-size:36px;font-weight:800;margin-top:6px;color:${c === '#FF6B57' ? c : '#fff'}">${v}</div><div style="font-size:13px;color:#7D8DAC">CPU</div></div>`).join(''), 'gap:12px;margin:20px 0') +
    text('Χρόνος απόκρισης (ms)', 15, 600, '#9FB0CF', 'margin-bottom:10px') + lines(596, 190, [{ values: [120, 128, 118, 132, 126, 121, 138, 134, 190, 262, 241, 168], color: b.accent, fill: 'rgba(255,122,26,.18)' }], { grid: '#202D47' }), 32), 'background:#101A2D;color:#fff;box-shadow:0 30px 60px rgba(0,0,0,.5),0 0 0 1.5px #2A3A5C') +
    toast(250, 530, 410, tile('BellRing', '#FFE3DE', '#C0392B'), 'db-01: υψηλή χρήση CPU', 'Ειδοποίηση στάλθηκε στις 03:12'),

  h21: (b) => {
    const stack = (x, name, tone, live) => card(x, 110, 270, 330, pad(text(name, 21, 800, undefined, 'margin-bottom:16px') + [0, 1, 2].map(() => row(`${icon('Server', 26, tone)}<span style="flex:1;margin:0 12px">${wire(110, 10)}</span>${dot(12, live ? green : '#C5CBD6')}`, `border:2px solid ${rule};border-radius:12px;padding:15px 14px;margin-bottom:12px`)).join('') + text(live ? 'Δέχεται όλη την κίνηση' : 'Σε αναμονή απόσυρσης', 15, 600, live ? green : muted, 'margin-top:4px'), 24))
    return stack(0, 'Παλιός πάροχος', muted, false) + stack(390, 'Νέος πάροχος', b.accent, true) + at(284, 245, 92, 60, svg(92, 60, `<path d="M6 30h70M58 10l24 20-24 20" fill="none" stroke="#F5E6CC" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`)) +
      card(70, 484, 520, 136, pad(row(`<b style="font-size:19px">Μεταφορά κίνησης</b><span style="flex:1"></span><b style="font-size:24px;color:${green}">100%</b>`, 'margin-bottom:12px') + progress(468, 1, green) + text('Χρόνος διακοπής: 0 λεπτά', 16, 600, muted, 'margin-top:12px'), 26))
  },

  h22: (b) => card(40, 40, 580, 590, pad(row(`${tile('GitCommitHorizontal', b.deep, b.accent, 52)}<div style="margin-left:14px">${heading('Διόρθωση στις απουσίες', 'main, από την ομάδα της πύλης', 22)}</div>`, 'margin-bottom:22px') +
    [['Build', '1 λ. 12 δ.'], ['Δοκιμές: 148 από 148', '2 λ. 40 δ.'], ['Έλεγχος ασφάλειας', '38 δ.'], ['Δοκιμαστικό περιβάλλον', '55 δ.'], ['Δημοσίευση', '41 δ.']].map(([n, t], i) => row(`<div style="position:relative">${check(green, 44)}${i < 4 ? `<div style="position:absolute;left:20px;top:44px;width:4px;height:32px;background:${green};opacity:.35"></div>` : ''}</div><b style="font-size:21px;margin-left:18px">${n}</b><span style="flex:1"></span><span style="color:${muted};font-size:16px">${t}</span>`, 'height:76px')).join('') +
    `<div style="margin-top:12px">${button(`${icon('Rocket', 22, b.deep)}Δημοσιεύτηκε στις 18:04`, b.accent, b.deep, 20)}</div>`, 34)),

  h23: (b) => phone(150, 4, 350, 656, `<div style="position:relative;height:340px;background:#10202B;display:flex;align-items:center;justify-content:center"><div style="padding:16px;background:#fff;border-radius:16px;transform:rotate(-4deg)">${qr(180, 23, '#0B3C5D')}</div>${[['left:42px;top:38px', '5px 0 0 5px'], ['right:42px;top:38px', '5px 5px 0 0'], ['left:42px;bottom:38px', '0 0 5px 5px'], ['right:42px;bottom:38px', '0 5px 5px 0']].map(([p, bw]) => `<div style="position:absolute;${p};width:46px;height:46px;border:solid ${b.accent};border-width:${bw}"></div>`).join('')}</div>` +
    pad(row(`${check(green, 54)}<div style="margin-left:14px">${heading('Έγκυρο εισιτήριο', 'Α. Μαυρίδη, 2 άτομα', 22)}</div>`, 'margin-bottom:16px') + row(chip('Μεγανήσι 09:30', '#E5F0F5', b.bg, 15) + chip('18 / 24', '#E5F0F5', b.bg, 15), 'gap:8px;margin-bottom:18px') + button('Επόμενο εισιτήριο', b.bg, '#fff', 19), 24)) +
    chip(`${icon('WifiOff', 20, '#fff')}Δουλεύει χωρίς σήμα`, b.accent, '#fff', 18, 'position:absolute;left:390px;top:96px;box-shadow:0 12px 28px rgba(0,0,0,.3)'),

  h24: (b) => phone(150, 4, 350, 656, `<div style="position:relative">${art.figure(326, 220)}<div style="position:absolute;left:133px;top:80px;width:60px;height:60px;border-radius:50%;background:rgba(255,255,255,.92);display:flex;align-items:center;justify-content:center">${icon('Play', 28, b.bg, 2.6)}</div></div>` +
    pad(heading('Πρόγραμμα ώμου', 'από τη φυσικοθεραπεύτριά σας', 22) + [['Εκκρεμές', '3 × 10', true], ['Διάταση πετσέτας', '3 × 30 δ.', true], ['Έξω στροφή με λάστιχο', '2 × 12', false], ['Αναρρίχηση τοίχου', '2 × 10', false]].map(([n, s, done]) => item(done ? check(b.bg, 32) : `<span style="width:32px;height:32px;border-radius:50%;border:3px solid #CDD5DE;flex:none"></span>`, n, s)).join(''), 22)),

  h25: (b) => card(20, 80, 570, 350, pad(row(`${mark(b, 56, '#E9C9A0', b.accent, '#2B1A12')}<div style="margin-left:14px"><div style="font-family:'Brygada 1918';font-size:30px;font-weight:700">Αλεστό</div><div style="font-size:15px;color:#CDB394">Κάρτα πιστότητας</div></div>`, 'margin-bottom:28px') +
    `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:18px">${Array.from({ length: 10 }, (_, i) => `<div style="height:80px;border-radius:50%;width:80px;display:flex;align-items:center;justify-content:center;${i < 7 ? `background:${b.accent}` : 'border:3px dashed #7A5A46'}">${icon(i === 9 ? 'Gift' : 'Coffee', 38, i < 7 ? '#fff' : '#9C7B63')}</div>`).join('')}</div>` + text('3 καφέδες ακόμα και ο επόμενος είναι δώρο', 18, 600, '#E9C9A0', 'margin-top:24px'), 34), 'background:#2B1A12;color:#F5E6CC;box-shadow:0 34px 60px rgba(0,0,0,.45),0 0 0 2px #6A4634;transform:rotate(-3deg)') +
    card(446, 412, 214, 242, `<div style="display:flex;flex-direction:column;align-items:center;padding-top:20px">${qr(160, 25, '#2B1A12')}<b style="font-size:15px;margin-top:12px">Σάρωση στο ταμείο</b></div>`, 'transform:rotate(4deg)'),

  h26: (b) => {
    const contours = (w, h) => svg(w, h, `<rect width="${w}" height="${h}" fill="#E7E6D2"/>${[[90, 150], [240, 330]].map(([cx, cy]) => Array.from({ length: 8 }, (_, i) => `<ellipse cx="${cx + i * 3}" cy="${cy - i * 2}" rx="${22 + i * 24}" ry="${16 + i * 19}" fill="none" stroke="#B6B08A" stroke-width="1.8" transform="rotate(-24 ${cx} ${cy})"/>`).join('')).join('')}<path d="M-10 300C90 250 120 420 200 390S300 300 340 330" fill="none" stroke="#8CC3D6" stroke-width="12"/><path d="M60 410C90 340 40 300 110 260S130 190 200 170 230 110 262 80" fill="none" stroke="#B5562F" stroke-width="7" stroke-dasharray="3 13" stroke-linecap="round"/><circle cx="60" cy="410" r="11" fill="#2F3A35" stroke="#fff" stroke-width="4"/><circle cx="262" cy="80" r="13" fill="#B5562F" stroke="#fff" stroke-width="4"/>`)
    return phone(150, 4, 350, 656, `<div style="position:relative">${contours(326, 420)}${chip(`${icon('WifiOff', 15, '#fff')}Χάρτης αποθηκευμένος`, '#2F3A35', '#fff', 14, 'position:absolute;left:18px;top:14px')}</div>` +
      pad(heading('Γεφύρι του Κόκκορη', 'Μονοπάτι από τον ξενώνα', 21) + row([['6,4 χλμ.', 'απόσταση'], ['2 ώρ. 10’', 'διάρκεια'], ['310 μ.', 'υψομετρική']].map(([v, l]) => `<div style="flex:1">${text(v, 19, 800)}${text(l, 12, 500, muted)}</div>`).join(''), 'margin-top:14px'), 20))
  },

  h27: (b) => at(0, 200, 660, 330, row(art.jar(b, 200, 'Θυμαρίσιο', '#C97A12') + art.jar(b, 220, 'Πευκόμελο', '#8E4A10') + art.jar(b, 200, 'Ανθόμελο', '#E3A51F'), 'justify-content:space-between;align-items:flex-end')) +
    at(20, 540, 620, 20, '<div style="height:14px;border-radius:8px;background:#2A1F0C;opacity:.85"></div>'),

  h28: (b) => at(10, 60, 290, 420, art.bag(b, 280, 'Αιθιοπία', '#8E3B2A', 'γιασεμί, περγαμόντο'), 'transform:rotate(-5deg)') + at(300, 20, 320, 470, art.bag(b, 310, 'Κολομβία', '#1F3B35', 'καραμέλα, κεράσι'), 'transform:rotate(3deg)') +
    card(150, 488, 340, 164, pad(text('Κάρτα ποικιλίας', 14, 600, muted) + text('Κολομβία Huila', 25, 800, '#2B1A12', "font-family:'Brygada 1918'") + row([['Υψόμετρο', '1.750 μ.'], ['Επεξεργασία', 'Πλυμένος'], ['Καβούρδισμα', 'Μέτριο']].map(([l, v]) => `<div style="flex:1">${text(l, 12, 500, muted)}${text(v, 15, 700)}</div>`).join(''), 'margin-top:12px'), 24), 'transform:rotate(-2deg)'),

  h29: (b) => at(60, 20, 540, 390, svg(540, 390, `<path d="M20 20h500" stroke="#2F3A35" stroke-width="12" stroke-linecap="round"/><path d="M120 22v62M420 22v62" stroke="#2F3A35" stroke-width="6"/><rect x="40" y="84" width="460" height="286" rx="26" fill="#2F3A35"/><rect x="56" y="100" width="428" height="254" rx="16" fill="none" stroke="#E9E1D2" stroke-width="2.5"/><g transform="translate(205 112)">${mark(b, 130, '#E9E1D2', '#B5562F', '#2F3A35')}</g><text x="270" y="288" text-anchor="middle" font-family="'Alegreya'" font-weight="800" font-size="54" fill="#F3EDE0">Πέτρινο</text><text x="270" y="326" text-anchor="middle" font-family="'Alegreya'" font-size="22" fill="#CDBDA2" letter-spacing="3">ΞΕΝΩΝΑΣ ΣΤΟ ΖΑΓΟΡΙ</text>`)) +
    [['1', 'Βίκος'], ['2', 'Αώος'], ['3', 'Βοϊδομάτης']].map(([n, name], i) => card(40 + i * 200, 450, 180, 190, `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:190px"><div style="font-family:'Alegreya';font-size:82px;font-weight:800;color:#B5562F;line-height:1">${n}</div><div style="font-family:'Alegreya';font-size:24px;color:#2F3A35">${name}</div></div>`, 'background:#F6F1E6;border-radius:90px 90px 18px 18px')).join(''),

  h30: () => at(-20, 40, 680, 600, art.leaves(680, 600, 30)) + at(220, 40, 240, 620, art.bottle(230, '#6F7F1F', 'Extra Virgin Olive Oil', 'Natives Olivenöl Extra')),

  h31: (b) => card(40, 40, 580, 590, pad(row(`${tile('ShieldCheck', b.deep, '#fff', 54)}<div style="margin-left:14px">${heading('Έλεγχος αρχείου ασθενών', 'Ευρήματα κατά προτεραιότητα')}</div>`, 'margin-bottom:18px') +
    [['Υψηλός', 'Κοινός κωδικός στον υπολογιστή της γραμματείας', red], ['Υψηλός', 'Αντίγραφα χωρίς κρυπτογράφηση', red], ['Μέτριος', 'Λογαριασμός πρώην συνεργάτη ενεργός', amber], ['Μέτριος', 'Εκτυπώσεις σε κοινό χώρο', amber], ['Χαμηλός', 'Κλείδωμα οθόνης μετά από 30 λεπτά', green]].map(([level, finding, c]) => row(`<span style="width:96px;flex:none">${chip(level, `${c}22`, c, 15)}</span><span style="font-size:18px;margin-left:12px">${finding}</span>`, `height:78px;border-bottom:1.5px solid ${rule}`)).join(''), 34)),

  h32: (b) => phone(60, 4, 340, 656, pad(heading('Κωδικοί επαλήθευσης', 'Ανανεώνονται κάθε 30 δευτερόλεπτα', 21) + [['Λογιστικό πρόγραμμα', '481 027'], ['Email γραφείου', '936 514'], ['myAADE', '205 883'], ['Κοινός δίσκος', '614 290']].map(([n, c]) => `<div style="border-bottom:1.5px solid ${rule};padding:16px 0">${text(n, 15, 600, muted)}${row(`<b style="font-size:38px;color:${b.ink};letter-spacing:2px">${c}</b><span style="flex:1"></span>${donut(32, [{ value: 7, color: b.accent }, { value: 3, color: '#E3E7F0' }], 6)}`)}</div>`).join(''), 22)) +
    at(390, 190, 250, 250, `<div style="width:250px;height:250px;background:#FFE27A;transform:rotate(7deg);box-shadow:0 22px 40px rgba(0,0,0,.2);padding:34px 26px;font-size:25px;color:#4A3D05;font-weight:700;line-height:1.7">Κωδικοί γραφείου<br><span style="font-weight:500">admin / 12345<br>taxis: giorgos1</span></div>`) +
    at(388, 200, 260, 240, svg(260, 240, `<path d="M20 30L240 215M240 30L20 215" stroke="${red}" stroke-width="16" stroke-linecap="round" opacity=".9"/>`)) +
    toast(330, 520, 320, check(green, 46), 'Έλεγχος δύο βημάτων', 'ενεργός σε 6 από 6 άτομα'),

  h33: (b) => card(10, 60, 640, 500, pad(row(`${tile('Mail', '#F6E1DF', b.accent)}<div style="margin-left:14px">${heading('ΕΠΕΙΓΟΝ: ληξιπρόθεσμο τιμολόγιο', 'λογιστήριο@promitheytis-gr.co', 20)}</div>`, 'margin-bottom:22px') +
    `<div style="font-size:19px;line-height:1.75">Αγαπητοί συνεργάτες,<br>το τιμολόγιο πρέπει να εξοφληθεί <mark style="background:#FFDCD8;padding:2px 4px">μέσα σε 2 ώρες</mark>.<br>Ο τραπεζικός μας λογαριασμός <mark style="background:#FFDCD8;padding:2px 4px">άλλαξε</mark>:<br><b>GR96 •••• •••• 7710</b></div>` +
    `<div style="margin-top:22px;border:2px dashed ${red};border-radius:14px;padding:16px">${row(`${icon('Paperclip', 24, red)}<b style="font-size:18px;margin-left:12px">timologio_4471.pdf.exe</b>`)}</div>`, 32)) +
    [['Ψεύτικο domain', 380, 36], ['Πίεση χρόνου', 450, 160], ['Εκτελέσιμο αρχείο', 360, 520]].map(([n, x, y]) => chip(`${icon('TriangleAlert', 19, '#fff')}${n}`, red, '#fff', 18, `position:absolute;left:${x}px;top:${y}px;box-shadow:0 12px 26px rgba(0,0,0,.25)`)).join(''),

  h34: (b) => card(0, 50, 660, 470, pad(row(`${heading('Παραγγελίες ανά ώρα', 'Μέσος όρος δύο ετών', 24)}<span style="flex:1"></span>${chip('Κέντρο', '#2B1A12', '#fff', 15)} ${chip('Λιμάνι', '#F1EBE3', '#2B1A12', 15)}`, 'gap:6px;margin-bottom:24px') +
    heatmap(600, 300, ['Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ'], ['07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17'], (r, c) => Math.min(1, Math.exp(-((c - 2) ** 2) / 4) * 0.85 + Math.exp(-((c - 8) ** 2) / 7) * 0.3 + (r >= 4 && c >= 1 && c <= 5 ? 0.3 : 0)), b.accent), 30)) +
    toast(180, 490, 440, tile('Users', b.accent, '#fff'), 'Δεύτερο άτομο: 08:00 με 11:00', 'Παρασκευή και Σάββατο'),

  h35: (b) => card(0, 40, 660, 580, pad(heading('Προτεινόμενη τιμή', 'Μεγανήσι, Αύγουστος', 25) + `<div style="margin:22px 0">${lines(596, 260, [{ values: [42, 45, 47, 52, 58, 63, 61, 55, 50, 54, 62, 66], color: b.accent, dots: true }], { band: { low: [39, 41, 43, 47, 52, 56, 54, 49, 45, 48, 55, 58], high: [45, 49, 51, 57, 64, 70, 68, 61, 55, 60, 69, 74], color: 'rgba(255,107,74,.16)' } })}</div>` +
    row([['Τρί', '48 €', '62%'], ['Πέμ', '52 €', '74%'], ['Σάβ', '63 €', '96%'], ['Κυρ', '61 €', '91%']].map(([d, p, f], i) => `<div style="flex:1;border-radius:16px;padding:16px;${i === 2 ? `background:${b.bg};color:#fff` : 'background:#EEF4F6'}"><div style="font-size:15px;font-weight:600;opacity:.75">${d}</div><div style="font-size:32px;font-weight:800">${p}</div><div style="font-size:13px;opacity:.75">πληρότητα ${f}</div></div>`).join(''), 'gap:10px'), 32)),

  h36: () => card(0, 60, 660, 540, pad(heading('Αξία αποθέματος ανά ανταλλακτικό', 'Κόκκινο: ακίνητο πάνω από 12 μήνες', 23) + `<div style="margin:30px 0 18px">${bars(596, 300, [1480, 1210, 2650, 760, 540, 1930, 420], { color: '#3A3C41', hi: 2, hiColor: '#D64545', labels: ['Φίλτρα', 'Δισκόπλ.', 'Συμπλ.', 'Μπουζί', 'Ιμάντες', 'Αμορτ.', 'Λάμπες'] })}</div>` +
    row(`${tile('TriangleAlert', '#FFF2B8', '#26272A')}<div style="margin-left:14px">${text('4.580 € ακίνητα στο ράφι', 22, 800)}${text('Συμπλέκτες και αμορτισέρ παλιών μοντέλων', 15, 500, muted)}</div>`), 32)),

  h37: (b) => {
    const field = art.hiveField(640, 500, 5)
    return card(10, 60, 640, 500, `<div style="position:relative">${field.picture}${field.hives.map((h) => `<div style="position:absolute;left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px;border:3px solid #D9FF4F;border-radius:6px"></div>`).join('')}${chip(`${icon('ScanSearch', 20, '#fff')}Θέση Ζάκρος, πτήση drone`, 'rgba(15,20,10,.82)', '#fff', 17, 'position:absolute;left:20px;top:18px')}</div>`) +
      toast(300, 520, 350, tile('Hexagon', b.accent, '#fff'), '18 κυψέλες βρέθηκαν', 'βεβαιότητα πάνω από 88%')
  },

  h38: (b) => {
    const gate = art.gateTruck(640, 440)
    const p = gate.plate
    return card(10, 40, 640, 440, `<div style="position:relative">${gate.picture}<div style="position:absolute;left:${p.x - 8}px;top:${p.y - 8}px;width:${p.w + 16}px;height:${p.h + 16}px;border:4px solid #55F29A;border-radius:6px"></div>${chip('ΝΕΡ 4821, 98%', '#55F29A', '#072814', 16, `position:absolute;left:${p.x - 8}px;top:${p.y + p.h + 18}px`)}${chip(`${dot(10, '#FF4D4D')}Κάμερα πύλης 1`, 'rgba(8,12,18,.8)', '#fff', 15, 'position:absolute;left:18px;top:16px')}</div>`, 'background:#000') +
      card(90, 500, 480, 150, pad([['07:42', 'ΝΕΡ 4821', 'Είσοδος', green], ['07:15', 'ΚΒΥ 3307', 'Έξοδος', b.accent]].map(([t, pl, d, c]) => row(`<span style="color:${muted};width:70px">${t}</span><b style="font-size:21px">${pl}</b><span style="flex:1"></span>${chip(d, `${c}22`, c, 15)}`, 'font-size:17px;height:55px')).join(''), 20))
  },

  h39: (b) => card(0, 60, 352, 520, pad(heading('Η κράτησή σας', 'Δωμάτιο Αώος, 2 άτομα', 23) + `<div style="margin:18px 0">${art.mountains(296, 140)}</div>` + [['Άφιξη', 'Παρ. 8 Ιανουαρίου'], ['Αναχώρηση', 'Κυρ. 10 Ιανουαρίου'], ['Σύνολο', '164 €']].map(([l, v]) => row(`<span style="color:${muted}">${l}</span><span style="flex:1"></span><b>${v}</b>`, `font-size:17px;padding:11px 0;border-bottom:1.5px solid ${rule}`)).join('') + `<div style="margin-top:18px">${button('Προκαταβολή 49 €', b.accent, '#fff', 19)}</div>`, 28)) +
    card(368, 270, 292, 300, pad(text('Ιανουάριος', 18, 800, undefined, 'margin-bottom:8px') + calendar(252, { first: 4, days: 31, marked: [8, 9], soft: [1, 2, 3, 15, 16], accent: b.accent, tint: '#F0E4D6', size: 13, cellH: 29 }), 20)) +
    toast(310, 60, 340, check(green, 46), 'Το ημερολόγιο ενημερώθηκε', 'αυτόματα, χωρίς τηλεφωνήματα'),

  h40: (b) => card(0, 60, 660, 540, pad(heading('Παραγγελίες πράσινου καφέ', 'Εκτίμηση τριμήνου σε κιλά', 24) + row([['Βραζιλία', '#2F4A3A'], ['Αιθιοπία', b.accent], ['Κολομβία', '#27415E']].map(([n, c]) => `<span style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:600">${dot(12, c)}${n}</span>`).join(''), 'gap:22px;margin:18px 0') +
    lines(596, 340, [{ values: [410, 395, 440, 465, 452, 498, 540, 575, null, null], color: '#2F4A3A' }, { values: [null, null, null, null, null, null, null, 575, 610, 642], color: '#2F4A3A', dash: true }, { values: [240, 262, 251, 280, 300, 288, 322, 335, null, null], color: b.accent }, { values: [null, null, null, null, null, null, null, 335, 366, 381], color: b.accent, dash: true }, { values: [180, 176, 195, 190, 214, 220, 216, 238, null, null], color: '#27415E' }, { values: [null, null, null, null, null, null, null, 238, 246, 262], color: '#27415E', dash: true }], { labels: ['Μάι', 'Ιούν', 'Ιούλ', 'Αύγ', 'Σεπ', 'Οκτ', 'Νοέ', 'Δεκ', 'Ιαν', 'Φεβ'] }), 32)),

  h41: (b) => card(0, 70, 320, 500, art.mountains(320, 270, { house: false, trail: true }) + pad(heading('Πεζοπορία στον Βίκο', '4 ώρες, με οδηγό', 22) + row(`<b style="font-size:28px">25 €</b><span style="color:${muted};margin-left:6px">/ άτομο</span>`, 'margin:18px 0') + button('Κράτηση', b.accent, '#fff', 18), 22), 'transform:rotate(-2deg)') +
    card(340, 100, 320, 500, `<div style="height:270px;background:#EBD9BE;display:flex;align-items:center;justify-content:center">${icon('CookingPot', 150, '#8C3E1F', 1.1)}</div>` + pad(heading('Ζαγορίσια πίτα', 'Μάθημα στην κουζίνα μας', 22) + row(`<b style="font-size:28px">30 €</b><span style="color:${muted};margin-left:6px">/ άτομο</span>`, 'margin:18px 0') + button('Κράτηση', '#2F3A35', '#fff', 18), 22), 'transform:rotate(2.5deg)'),

  h42: (b) => card(0, 60, 394, 540, pad(heading('Κατανάλωση ανά όχημα', 'Λίτρα ανά 100 χλμ.', 23) + `<div style="margin-top:32px">${bars(338, 350, [31, 29, 36, 28, 33, 39, 30], { color: '#26385C', hi: 5, hiColor: b.accent, labels: ['Φ-03', 'Φ-07', 'Φ-09', 'Φ-12', 'Φ-15', 'Φ-18', 'Φ-21'] })}</div>` + text('Το Φ-18 καίει 22% πάνω από τον μέσο όρο', 16, 700, '#B25400', 'margin-top:22px'), 28)) +
    card(406, 130, 254, 300, `<div style="display:flex;flex-direction:column;align-items:center;padding-top:26px"><div style="position:relative">${donut(170, [{ value: 18, color: b.accent }, { value: 82, color: '#E4E8F0' }], 28)}<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:38px;font-weight:800">18%</div></div><b style="font-size:19px;margin-top:20px">Άδεια χιλιόμετρα</b></div>`) +
    kpi(406, 450, 254, 150, 'Κόστος ανά δρομολόγιο', '214 €'),

  h43: (b) => phone(150, 4, 350, 656, pad(row(`${mark(b, 40, b.deep, b.accent, '#fff')}<b style="font-size:20px;margin-left:10px">Ανακοινώσεις</b>`, 'margin-bottom:10px') +
    [['Clock', 'Αλλαγή ώρας', 'Τα Μαθηματικά της Τρίτης στις 18:30', 'τώρα', '#FDF0D5'], ['FileText', 'Διαγώνισμα', 'Φυσική την Πέμπτη, κεφάλαια 3 και 4', '2 ώρ.', '#EEF0FB'], ['Award', 'Βαθμοί', 'Αναρτήθηκαν οι βαθμοί Χημείας', 'χθες', '#E2F4EA'], ['CalendarX', 'Αργία', 'Κλειστά τη Δευτέρα 7 Δεκεμβρίου', 'Δευ', '#FBE3E3']].map(([g, t, s, w, bg]) => `<div style="background:${bg};border-radius:18px;padding:15px;margin-top:12px">${row(`${icon(g, 21, b.deep)}<b style="font-size:17px;margin-left:10px">${t}</b><span style="flex:1"></span><span style="font-size:13px;color:${muted}">${w}</span>`)}<div style="font-size:15px;margin-top:6px;line-height:1.4">${s}</div></div>`).join(''), 20)),

  h44: (b) => browser(0, 40, 660, 580, 'thymari.example/de', pad(row(`${mark(b, 44, '#2A1F0C', b.accent, '#fff')}<b style="font-family:'Piazzolla';font-size:26px;margin-left:10px">Thymari</b><span style="flex:1"></span>${['EL', 'EN', 'DE'].map((l) => chip(l, l === 'DE' ? '#2A1F0C' : '#F4EEDF', l === 'DE' ? '#fff' : '#2A1F0C', 16)).join(' ')}`, 'gap:6px') +
    row(`<div style="width:200px;display:flex;justify-content:center;background:#FBF1D9;border-radius:18px;padding:14px 0">${art.jar(b, 140, 'Θυμαρίσιο', '#C97A12')}</div><div style="margin-left:26px">${heading('Thymianhonig aus Kreta', 'Roh und ungefiltert, 450 g', 23)}${text('9,90 €', 40, 800, undefined, 'margin:12px 0')}<div style="width:240px">${button('In den Warenkorb', b.accent, '#fff', 18)}</div></div>`, 'margin:22px 0') +
    table(['Versand nach', 'Kosten', 'Dauer'], [['Ελλάδα', '3,50 €', '1–2 ημέρες'], ['Deutschland', '8,90 €', '4–5 Tage'], ['Nederland', '9,40 €', '4–6 dagen']], [2, 1, 1.4], { size: 17, pad: 11 }), 28)),

  h45: (b) => phone(150, 4, 350, 656, pad(`<div style="text-align:center">${tile('MessageSquare', b.bg, '#fff', 56, 28)}${text('Κίνηση Φυσικοθεραπεία', 17, 800, undefined, 'margin:8px 0 24px')}</div>` +
    text('Σήμερα, 11:00', 13, 600, muted, 'text-align:center;margin-bottom:10px') + `<div style="background:#EDF1F0;border-radius:20px 20px 20px 6px;padding:17px;font-size:17px;line-height:1.5;margin-right:30px">Υπενθύμιση: αύριο Τετάρτη στις 10:30 έχετε ραντεβού. Απαντήστε ΝΑΙ για επιβεβαίωση ή ΟΧΙ για ακύρωση.</div>` +
    `<div style="width:90px;margin:14px 0 0 auto;background:${b.bg};color:#fff;border-radius:20px 20px 6px 20px;padding:13px 0;text-align:center;font-size:19px;font-weight:700">ΝΑΙ</div>` +
    `<div style="background:#EDF1F0;border-radius:20px 20px 20px 6px;padding:17px;font-size:17px;margin:14px 60px 0 0">Ευχαριστούμε, σας περιμένουμε!</div>`, 20)) +
    toast(370, 540, 290, check(green, 46), 'Επιβεβαιώθηκε', 'Τετάρτη 10:30'),

  h46: (b) => at(0, 90, 460, 340, art.boatSide(b, 460)) + at(330, 280, 320, 320, art.tshirt(b, 320, '#fff', b.bg, b.accent), 'transform:rotate(7deg);filter:drop-shadow(0 22px 28px rgba(0,0,0,.32))') +
    card(40, 480, 250, 130, row(`${mark(b, 74, b.bg, b.accent, '#fff')}<div style="margin-left:14px;font-family:'Comfortaa';font-weight:700;font-size:34px;color:${b.bg}">Κύμα</div>`, 'height:130px;justify-content:center'), 'transform:rotate(-4deg)'),

  h47: (b) => card(10, 50, 640, 540, pad(row(`${tile('Cloud', '#151515', '#fff')}<div style="margin-left:14px">${heading('Αρχείο έργων', 'Πρόσβαση ανά ομάδα')}</div>`, 'margin-bottom:18px') +
    [['Κατοικία Ψυχικού', 'Γραφείο, Εργοτάξιο Α', ['ΕΚ', 'ΜΤ', 'ΝΒ']], ['Σχολείο Μεταμόρφωσης', 'Γραφείο, Στατικοί', ['ΕΚ', 'ΔΠ']], ['Γραφεία Αμαρουσίου', 'Γραφείο, Εργοτάξιο Β', ['ΜΤ', 'ΣΛ', 'ΝΒ', 'ΕΚ']], ['Αναστήλωση Πλάκας', 'Μόνο γραφείο', ['ΕΚ']], ['Αποθήκη Ασπροπύργου', 'Γραφείο, Η/Μ', ['ΔΠ', 'ΣΛ']]].map(([n, s, who]) => item(tile('Folder', '#F1EFE8', b.accent, 46, 11), n, s, row(who.map((w, i) => `<span style="width:40px;height:40px;border-radius:50%;border:3px solid #fff;margin-left:-10px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#fff;background:${['#151515', '#6E6A5E', '#D7372F', '#35606E'][i % 4]}">${w}</span>`).join(''), 'padding-left:10px'))).join(''), 34)),

  h48: (b) => card(40, 60, 580, 530, pad(row(`${tile('DatabaseBackup', b.deep, '#fff', 56)}<div style="margin-left:14px">${heading('Δοκιμή επαναφοράς', 'Αντίγραφο της 28ης Νοεμβρίου')}</div>`) +
    row(`<b style="font-size:68px;color:${b.accent}">74%</b><span style="flex:1"></span><div style="text-align:right">${text('Απομένουν', 15, 500, muted)}${text('12 λεπτά', 24, 800)}</div>`, 'margin:20px 0 6px') + progress(512, 0.74, b.accent, 18) +
    `<div style="margin-top:22px">${[['Λήψη αντιγράφου', true], ['Έλεγχος ακεραιότητας', true], ['Άνοιγμα φακέλων ασθενών', false], ['Αναφορά αποτελέσματος', false]].map(([n, done]) => row(`${done ? check(green, 34) : `<span style="width:34px;height:34px;border-radius:50%;border:3px solid #CDD5DE"></span>`}<span style="font-size:19px;margin-left:14px;font-weight:${done ? 700 : 500}">${n}</span>`, 'height:56px')).join('')}</div>`, 34)),

  h49: (b) => card(0, 60, 660, 540, pad(row(`${heading('Απόδοση ανά χωριό', 'Λίτρα λαδιού ανά 100 κιλά ελιές', 24)}<span style="flex:1"></span>${chip('2021–2025', '#EEF0DF', b.panel, 15)}`) + `<div style="margin:34px 0 26px">${bars(596, 280, [19.2, 22.4, 17.8, 20.9, 23.6, 18.5], { color: '#8C9A4A', hi: 4, hiColor: b.panel, labels: ['Θουρία', 'Άρις', 'Μεσσήνη', 'Ανδρούσα', 'Αβία', 'Πεταλίδι'] })}</div>` +
    row([['Παραλαβή 2025', '612 τόνοι'], ['Μέση απόδοση', '20,4 %'], ['Παραγωγοί', '184']].map(([l, v]) => `<div style="flex:1">${text(l, 14, 600, muted)}${text(v, 28, 800, b.panel)}</div>`).join(''), 'gap:12px'), 32)),

  h50: (b) => card(0, 60, 660, 540, `<div style="position:relative">${art.seaScene(660, 300)}<div style="position:absolute;left:290px;top:110px;width:80px;height:80px;border-radius:50%;background:rgba(255,255,255,.9);display:flex;align-items:center;justify-content:center">${icon('Play', 36, b.bg, 2.6)}</div>${chip('00:12 / 00:30', 'rgba(5,15,22,.75)', '#fff', 15, 'position:absolute;right:18px;bottom:14px')}</div>` +
    `<div style="position:relative;padding:22px 24px">${[['Film', [150, 110, 190, 100], '#2B84AD'], ['Type', [0, 130, 0, 170], b.accent], ['Music', [570], '#4DA586']].map(([g, parts, c], r) => row(`<span style="width:34px">${icon(g, 20, '#8FB4C6')}</span>${parts.map((w, i) => w ? `<span style="width:${w}px;height:46px;border-radius:9px;background:${c};margin-right:4px"></span>` : `<span style="width:${[130, 0, 90, 0][i] || 90}px;margin-right:4px"></span>`).join('')}`, 'margin-bottom:10px')).join('')}<div style="position:absolute;left:312px;top:12px;width:4px;height:186px;background:#fff;border-radius:4px"></div></div>`, 'background:#0E2230;color:#fff;box-shadow:0 30px 60px rgba(0,0,0,.45),0 0 0 1.5px #2A566E'),

  h51: (b) => card(0, 50, 660, 560, pad(row(`${tile('Languages', b.deep, '#fff', 52)}<div style="margin-left:14px">${heading('Πύλη πελατών', 'Ελληνικά προς αγγλικά')}</div><span style="flex:1"></span>${chip('62 / 104', '#FFEBD9', '#B25400', 17)}`, 'margin-bottom:20px') +
    table(['Ελληνικά', 'English', ''], [['Παρακολούθηση αποστολής', 'Track shipment', check(green, 26)], ['Δελτίο αποστολής', 'Consignment note', check(green, 26)], ['Φορτωτική', 'Bill of lading', check(green, 26)], ['Παραλήπτης', 'Consignee', check(green, 26)], ['Εκτελωνισμός', 'Customs clearance', check(green, 26)], ['Αναμονή παραλαβής', '<span style="color:#9AA3B5">Awaiting pick…</span>', icon('Pencil', 22, b.accent)]], [2.4, 2.2, 0.35], { size: 19, pad: 17 }), 34)),
}

// Composition of each poster: split panel, disc, tilted sheet or mirrored text.
const LAYOUT_CYCLE = ['split', 'disc', 'sheet', 'mirror']

const ROLE_LINES = { 'AI Automation Engineer': ['AI Automation', 'Engineer'] }
const roleLines = (role) => ROLE_LINES[role] || role.split(' ')

function composition(b, layout) {
  const big = (x, y, size, extra) => at(x, y, size, size, '', `background:${b.panel};${extra}`)
  if (layout === 'split') return { back: at(884, 0, 716, 900, '', `background:${b.panel}`), scene: 'left:912px;top:120px', text: 'left:92px;width:740px' }
  if (layout === 'disc') return { back: big(810, -20, 940, 'border-radius:50%'), scene: 'left:890px;top:124px;transform:rotate(-2.5deg)', text: 'left:92px;width:740px' }
  if (layout === 'sheet') return { back: big(930, -150, 1000, 'border-radius:110px;transform:rotate(14deg);height:1180px'), scene: 'left:892px;top:128px;transform:rotate(2.5deg)', text: 'left:92px;width:740px' }
  return { back: at(0, 0, 716, 900, '', `background:${b.panel}`), scene: 'left:28px;top:120px', text: 'left:804px;width:704px' }
}

/** Poster body (1600x900) for one listing of the merged seed data. */
function posterHtml(number, project) {
  const b = BRANDS[project.client]
  const id = `h${String(number).padStart(2, '0')}`
  if (!b || !SCENES[id]) throw new Error(`no brand or scene for ${id} (${project.client})`)
  const [role, ...rest] = project.title.split(':')
  const headline = rest.join(':').trim()
  const layout = LAYOUT_CYCLE[(number - 1) % LAYOUT_CYCLE.length]
  const c = composition(b, layout)
  const kicker = number % 2 ? 'ΖΗΤΕΙΤΑΙ' : 'ΑΝΑΖΗΤΟΥΜΕ'
  const display = `font-family:'${b.font}';font-weight:${b.weight};${b.italic ? 'font-style:italic;' : ''}`
  const lines = roleLines(role.trim()).map((l) => `<div><span data-fit-line style="display:inline-block;white-space:nowrap;padding-right:6px">${l}</span></div>`).join('')
  const footMark = b.mark ? mark(b, 62, b.ink, b.accent, b.bg) : mark(b, 44, b.ink, b.accent, b.bg)
  return `<div style="position:relative;width:1600px;height:900px;overflow:hidden;background:${b.bg};color:${b.ink}">
    ${c.back}
    <div data-scene style="position:absolute;width:660px;height:660px;${c.scene}">${SCENES[id](b)}</div>
    <div data-copy style="position:absolute;top:84px;height:736px;display:flex;flex-direction:column;${c.text}">
      <div style="flex:1;display:flex;flex-direction:column;justify-content:center">
        <div style="${display}font-size:36px;letter-spacing:.14em;color:${b.sub}">${kicker}</div>
        <div data-fit="${b.max || 156}" style="${display}line-height:.98;margin:20px 0 34px;${b.upper ? 'text-transform:uppercase' : ''}">${lines}</div>
        <div data-sub style="font-family:'${b.font}', Inter;font-size:46px;font-weight:${Math.min(b.weight, 600)};line-height:1.22;color:${b.sub};max-width:700px;text-wrap:balance">${headline}</div>
      </div>
      <div data-foot style="display:flex;align-items:center;gap:18px">${footMark}<div style="font-size:25px;line-height:1.35"><div style="font-weight:700">${b.trade}, ${b.city}</div><div style="opacity:.78">Αιτήσεις στο ErgoHub</div></div></div>
    </div>
  </div>`
}

module.exports = { posterHtml, SCENES }

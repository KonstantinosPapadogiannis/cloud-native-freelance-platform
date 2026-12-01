// The 19 portfolio images of the demo freelancers: the finished product, shown as screens or printed work.
// Cards crop top and bottom, so everything that matters sits between y=180 and y=1020.
const k = require('./kit.cjs')
const art = require('./art.cjs')
const { BRANDS, mark } = require('./brands.cjs')

const { icon, at, card, text, chip, button, dot, tile, row, table, browser, phone, svg, bars, lines, heatmap, donut, map, pin, qr, calendar, progress, toggle, check, rng } = k

const muted = '#7A8499'
const rule = '#E8EBF1'
const green = '#1E9E6A'
const red = '#D64545'
const amber = '#E9A23B'

const pad = (inner, p = 36) => `<div style="padding:${p}px">${inner}</div>`
const heading = (title, sub, size = 34) => `<div>${text(title, size, 800)}${sub ? text(sub, 20, 500, muted, 'margin-top:6px') : ''}</div>`
const item = (lead, title, sub, trail = '', extra = '') =>
  row(`${lead}<div style="flex:1;min-width:0;margin-left:16px">${text(title, 22, 700)}${sub ? text(sub, 17, 500, muted) : ''}</div>${trail}`, `padding:16px 0;border-bottom:1.5px solid ${rule};${extra}`)
const toast = (x, y, w, lead, title, sub) =>
  card(x, y, w, 112, row(`${lead}<div style="margin-left:18px">${text(title, 24, 800)}${text(sub, 18, 500, muted)}</div>`, 'height:112px;padding:0 26px'))
const stat = (value, label, color = '#172033', extra = '') =>
  `<div style="${extra}">${text(value, 52, 800, color, 'line-height:1.05')}${text(label, 18, 600, muted)}</div>`
const plate = (value, size = 30) =>
  `<span style="display:inline-flex;align-items:stretch;border:3px solid #1B1E24;border-radius:8px;overflow:hidden;background:#fff;flex:none"><span style="background:#1547A8;color:#fff;font-size:${size * 0.45}px;font-weight:700;display:flex;align-items:flex-end;padding:0 5px 3px">GR</span><span style="font-family:'Fira Sans Condensed';font-weight:800;font-size:${size}px;color:#1B1E24;padding:2px 12px;letter-spacing:1px;white-space:nowrap">${value}</span></span>`

// Brand lockup for application headers.
const lockup = (b, name, color, size = 40) =>
  row(`${mark(b, size, color, b.accent, b.panel)}<span style="margin-left:12px;font-family:'${b.font}';font-weight:${b.weight};font-size:${size * 0.66}px;color:${color}">${name}</span>`)
const sidebar = (w, h, bg, head, items, active = 0, ink = '#fff', accent = '#fff') =>
  at(0, 0, w, h, pad(head + `<div style="margin-top:42px">${items.map(([g, t], i) => row(`${icon(g, 26, i === active ? accent : ink)}<span style="margin-left:14px">${t}</span>`, `height:62px;padding:0 16px;margin-bottom:6px;border-radius:14px;font-size:20px;font-weight:600;color:${ink};${i === active ? 'background:rgba(255,255,255,.13);' : 'opacity:.72'}`)).join('')}</div>`, 24), `background:${bg}`)

// A desktop window filling most of the canvas.
const window_ = (url, body, extra = {}) => browser(110, 100, 1380, 1000, url, body, extra)
const backdrop = (color, shape) => at(0, 0, 1600, 1200, '', `background:${color}`) + (shape ? at(760, -260, 1300, 1300, '', `background:${shape};border-radius:50%`) : '')

const WORKS = {
  'work-garage': () => {
    const b = BRANDS.panagiotis_karras
    const cars = [['ΙΚΜ 4821', 'Δ. Παπαδόπουλος', 'Toyota Yaris', '12 Νοε', 'Λάδια, φίλτρα'], ['ΥΖΕ 7310', 'Μ. Αντωνίου', 'VW Golf', '09 Νοε', 'Φρένα εμπρός'], ['ΙΒΡ 2264', 'Κ. Σταθόπουλος', 'Nissan Qashqai', '03 Νοε', 'Ιμάντας'], ['ΧΗΝ 9057', 'Ε. Κυριακίδου', 'Peugeot 208', '28 Οκτ', 'ΚΤΕΟ'], ['ΙΑΤ 1188', 'Π. Λαμπράκης', 'Ford Focus', '21 Οκτ', 'Συμπλέκτης']]
    return backdrop(b.bg, b.panel) + window_('pelates.karras-service.example', sidebar(260, 950, b.deep, lockup(b, 'ΚΑΡΡΑΣ', '#fff', 44), [['Users', 'Πελάτες'], ['Car', 'Οχήματα'], ['Wrench', 'Εργασίες'], ['Package', 'Αποθήκη'], ['FileText', 'Παραστατικά']], 0, '#fff', b.accent) +
      at(260, 0, 1120, 950, pad(row(`${heading('Πελατολόγιο', '1.800 καρτέλες από το παλιό πρόγραμμα', 40)}<span style="flex:1"></span>${chip(`${icon('Plus', 20, '#17181A')}Νέα καρτέλα`, b.accent, '#17181A', 20)}`) +
        row(`${icon('Search', 34, muted)}<span style="margin:0 22px">${plate('ΙΚΜ 4821', 44)}</span><span style="flex:1"></span>${chip('1 αποτέλεσμα σε 38 ms', '#EEF0F4', '#3A4256', 18)}`, 'border:3px solid #26272A;border-radius:18px;padding:20px 28px;margin:30px 0 34px') +
        table(['Πινακίδα', 'Πελάτης', 'Όχημα', 'Τελευταία', 'Εργασία'], cars.map(([p, n, c, d, w], i) => [plate(p, 24), `<b>${n}</b>`, c, d, chip(w, i === 0 ? '#FFF2B8' : '#EEF0F4', '#26272A', 17)]), [1.5, 1.7, 1.5, 0.9, 1.5], { size: 21, pad: 25 }), 44)))
  },

  'work-fleet': () => {
    const b = BRANDS.orizon_metaforiki
    return backdrop(b.bg, b.panel) + window_('track.orizon-logistics.example', `<div style="position:relative">${map(1380, 950, { seed: 21, route: [[0.1, 0.82], [0.24, 0.55], [0.4, 0.62], [0.5, 0.34], [0.7, 0.24]], color: b.accent })}</div>` +
      pin(330, 520, 'Truck', b.deep, 86) + pin(690, 322, 'Truck', b.accent, 96) + pin(560, 700, 'Truck', '#5D6B85', 70) + pin(180, 250, 'Truck', '#5D6B85', 70) + pin(850, 600, 'Truck', '#5D6B85', 70) +
      card(36, 30, 430, 120, row(`${tile('Truck', b.accent, '#fff', 68, 18)}${stat('22', 'οχήματα σε παρακολούθηση', b.bg, 'margin-left:20px')}`, 'height:120px;padding:0 24px')) +
      card(920, 40, 420, 860, pad(heading('Αποστολή TH-2291', 'Θεσσαλονίκη προς Λάρισα', 28) + `<div style="margin:24px 0">${chip(`${dot(12, b.accent)}Καθ’ οδόν, 64%`, '#FFEBD9', '#B25400', 20)}</div>` + progress(348, 0.64, b.accent, 18) +
        `<div style="margin-top:28px">${[['Παραλαβή από αποθήκη', '11:20', true], ['Διόδια Μαλγάρων', '11:58', true], ['Κόμβος Κατερίνης', '12:41', true], ['Τέμπη', '13:30', false], ['Παράδοση στη Λάρισα', '14:35', false]].map(([n, t, done]) => item(done ? check(b.accent, 40) : `<span style="width:40px;height:40px;border-radius:50%;border:4px solid #D3D9E3;flex:none"></span>`, n, t)).join('')}</div>`, 36)))
  },

  'work-dental': () => {
    const b = BRANDS.eleni_anagnostopoulou
    const slots = ['09:00', '09:45', '10:30', '11:15', '12:00', '13:15', '17:00', '17:45', '18:30']
    return backdrop(b.panel, '#B4DDD0') + browser(90, 110, 1140, 940, 'odontiatreio-anagnostopoulou.example', pad(row(`${lockup(b, 'Οδοντιατρείο', b.deep, 46)}<span style="flex:1"></span><span style="font-size:20px;font-weight:600;color:${b.deep}">Υπηρεσίες</span><span style="font-size:20px;font-weight:600;color:${b.deep};margin-left:34px">Επικοινωνία</span><span style="width:190px"></span>`) +
      `<div style="font-family:'${b.font}';font-weight:800;font-size:66px;line-height:1.08;color:${b.deep};margin:48px 0 14px">Κλείστε ραντεβού<br>σε ένα λεπτό</div>` + text('Μαιζώνος 94, Πάτρα', 24, 500, muted, 'margin-bottom:36px') +
      text('Πέμπτη 10 Δεκεμβρίου', 24, 700, b.deep, 'margin-bottom:18px') + `<div style="display:grid;grid-template-columns:repeat(3,200px);gap:16px">${slots.map((s, i) => `<div style="text-align:center;padding:20px 0;border-radius:16px;font-size:28px;font-weight:700;${i === 2 ? `background:${b.accent};color:#fff` : i === 4 || i === 6 ? 'background:#F1F3F5;color:#B4BBC7;text-decoration:line-through' : `border:3px solid ${b.panel};color:${b.deep}`}">${s}</div>`).join('')}</div>`, 56), {}) +
      phone(1080, 250, 420, 860, pad(heading('Το ραντεβού σας', '', 28) + `<div style="background:${b.bg};border-radius:24px;padding:30px;margin-top:24px;text-align:center">${check(b.accent, 92)}${text('Πέμπτη, 10:30', 36, 800, b.deep, 'margin-top:18px')}${text('Καθαρισμός', 22, 500, muted)}</div>` + item(tile('MessageSquare', b.bg, b.deep, 52), 'Υπενθύμιση SMS', 'την προηγούμενη μέρα', toggle(true, b.accent), 'margin-top:14px') + item(tile('CalendarPlus', b.bg, b.deep, 52), 'Στο ημερολόγιό μου', '') + `<div style="margin-top:34px">${button('Αλλαγή ώρας', b.deep, '#fff', 23)}</div>`, 28))
  },

  'work-guesthouse': () => {
    const b = BRANDS.petrino_xenonas
    return backdrop(b.deep, '#415049') + browser(90, 110, 1180, 950, 'petrino-zagori.example', `<div style="position:relative">${art.mountains(1180, 450, { sunX: 0.44 })}<div style="position:absolute;left:46px;top:34px;font-family:'Alegreya';font-weight:800;font-size:76px;color:#2F3A35">Πέτρινο</div><div style="position:absolute;right:40px;top:44px">${chip('Ελληνικά', b.deep, '#fff', 20)} ${chip('English', '#fff', b.deep, 20)}</div></div>` +
      row(`<div style="width:520px">${row(`<b style="font-size:27px">Ιούνιος</b><span style="flex:1"></span>${icon('ChevronLeft', 28, muted)}${icon('ChevronRight', 28, muted)}`, 'margin-bottom:12px')}${calendar(520, { first: 1, days: 30, marked: [12, 13, 14], soft: [5, 6, 20, 21, 27, 28], accent: b.accent, tint: '#F0E4D6', size: 20, cellH: 46 })}</div><div style="flex:1;margin-left:56px">${heading('Δωμάτιο Βίκος', '2 άτομα, τζάκι, θέα στο φαράγγι', 38)}${text('234 € <span style="font-size:24px;color:#7A8499;font-weight:500">για 3 βραδιές</span>', 54, 800, b.deep, 'margin:26px 0 30px')}<div style="width:340px">${button('Κράτηση', b.accent, '#fff', 28)}</div></div>`, 'padding:34px 46px;align-items:flex-start')) +
      phone(1110, 300, 400, 830, art.mountains(376, 300) + pad(heading('Pétrino Guesthouse', 'Zagori, Epirus', 26) + item(tile('BedDouble', '#F0E4D6', b.accent, 50), 'Vikos room', 'from €78', icon('ChevronRight', 24, muted)) + item(tile('BedDouble', '#F0E4D6', b.accent, 50), 'Aoos suite', 'from €96', icon('ChevronRight', 24, muted)) + `<div style="margin-top:28px">${button('Check availability', b.deep, '#fff', 22)}</div>`, 28))
  },

  'work-loyalty': () => {
    const b = BRANDS.alesto_kafekopteio
    const stamps = (n) => `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:12px">${Array.from({ length: 10 }, (_, i) => `<div style="height:48px;width:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;${i < n ? `background:${b.accent}` : 'border:3px dashed #C8AD96'}">${icon(i === 9 ? 'Gift' : 'Coffee', 24, i < n ? '#fff' : '#B79A82')}</div>`).join('')}</div>`
    const head = row(`${mark(b, 50, '#2B1A12', b.accent, '#fff')}<span style="margin-left:12px;font-family:'Brygada 1918';font-weight:700;font-size:34px">Αλεστό</span>`, 'margin-bottom:26px')
    return backdrop(b.bg, b.panel) +
      phone(110, 250, 420, 860, pad(head + heading('Δείξτε το στο ταμείο', 'Κωδικός μέλους 0482', 26) + `<div style="display:flex;justify-content:center;margin:46px 0;padding:24px;border:4px solid #F0E4D6;border-radius:30px">${qr(270, 31, '#2B1A12')}</div>` + button('Προσθήκη στο Wallet', '#2B1A12', '#fff', 23), 30), { ink: '#2B1A12' }) +
      phone(580, 120, 440, 920, pad(head + `<div style="background:#2B1A12;border-radius:30px;padding:30px;color:#F5E6CC">${text('Η κάρτα σας', 20, 600, '#CDB394')}${text('7 από 10 καφέδες', 33, 800, '#fff', 'margin:4px 0 24px')}${stamps(7)}</div>` + item(tile('Coffee', '#F7EBDD', b.accent, 54), 'Flat white', 'Σήμερα 09:12', '<b style="font-size:22px">+1</b>', 'margin-top:20px') + item(tile('ShoppingBag', '#F7EBDD', b.accent, 54), 'Βραζιλία 250 g', 'Σάββατο', '<b style="font-size:22px">+2</b>') + item(tile('Coffee', '#F7EBDD', b.accent, 54), 'Espresso διπλός', 'Παρασκευή', '<b style="font-size:22px">+1</b>'), 30), { ink: '#2B1A12' }) +
      phone(1070, 250, 420, 860, `<div style="background:#F7EBDD;display:flex;justify-content:center;padding:36px 0 22px">${art.bag(b, 230, 'Αιθιοπία', '#8E3B2A', 'γιασεμί, περγαμόντο')}</div>` + pad(chip('Νέα ποικιλία', b.accent, '#fff', 19) + text('Αιθιοπία Guji', 38, 800, '#2B1A12', "font-family:'Brygada 1918';margin:16px 0 8px") + text('Καβουρδίστηκε χθες. Διαθέσιμη και στα δύο καταστήματα.', 21, 500, muted, 'line-height:1.45;margin-bottom:28px') + button('Κράτησε μου μία', '#2B1A12', '#fff', 23), 30), { ink: '#2B1A12' })
  },

  'work-checkin': () => {
    const b = BRANDS.kyma_sailing
    const people = [['Α. Μαυρίδη', 2, true], ['Ν. Καλογήρου', 4, true], ['J. Becker', 2, true], ['Φ. Δημητρίου', 1, true], ['L. Rossi', 3, false], ['Γ. Πετράκης', 2, false]]
    return backdrop(b.bg, b.panel) +
      phone(230, 130, 500, 940, `<div style="position:relative;height:500px;background:#10202B;display:flex;align-items:center;justify-content:center"><div style="padding:22px;background:#fff;border-radius:22px;transform:rotate(-4deg)">${qr(260, 41, '#0B3C5D')}</div>${[['left:52px;top:56px', '7px 0 0 7px'], ['right:52px;top:56px', '7px 7px 0 0'], ['left:52px;bottom:56px', '0 0 7px 7px'], ['right:52px;bottom:56px', '0 7px 7px 0']].map(([p, bw]) => `<div style="position:absolute;${p};width:66px;height:66px;border:solid ${b.accent};border-width:${bw}"></div>`).join('')}</div>` +
        pad(row(`${check(green, 76)}<div style="margin-left:20px">${heading('Έγκυρο εισιτήριο', 'Α. Μαυρίδη, 2 άτομα', 31)}</div>`, 'margin-bottom:28px') + button('Επόμενο εισιτήριο', b.bg, '#fff', 25), 32)) +
      phone(830, 220, 500, 940, pad(heading('Μεγανήσι, 09:30', 'Λίστα επιβατών', 30) + `<div style="margin:22px 0">${row(`<b style="font-size:60px;color:${b.bg}">18</b><span style="font-size:24px;color:${muted};margin-left:10px">από 24 επιβιβάστηκαν</span>`, 'align-items:baseline')}${progress(412, 0.75, b.accent, 18)}</div>` + people.map(([n, c, on]) => item(on ? check(green, 40) : `<span style="width:40px;height:40px;border-radius:50%;border:4px solid #D3D9E3;flex:none"></span>`, n, c === 1 ? '1 άτομο' : `${c} άτομα`)).join(''), 32)) +
      chip(`${icon('WifiOff', 30, '#fff')}Λειτουργεί χωρίς δίκτυο`, b.accent, '#fff', 28, 'position:absolute;left:1030px;top:150px;box-shadow:0 18px 36px rgba(0,0,0,.3)')
  },

  'work-shifts': () => {
    const people = [['Μαρία', [[0, 4, '#3F51C9'], [5, 7, '#9AA5EA']]], ['Νίκος', [[1, 5, '#3F51C9'], [8, 11, '#3F51C9']]], ['Ελένη', [[2, 6, '#E4572E']]], ['Σάκης', [[6, 11, '#3F51C9']]]]
    const hours = ['07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17']
    return backdrop('#2F3C9E', '#4452BC') + window_('analytics.example/vardies', pad(row(`${heading('Ζήτηση και βάρδιες', 'Παραγγελίες ανά ώρα, μέσος όρος 24 μηνών', 40)}<span style="flex:1"></span>${chip('Όλες οι εβδομάδες', '#EEF0FB', '#2F3C9E', 19)}`, 'margin-bottom:34px') +
      heatmap(1300, 400, ['Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ'], hours, (r, c) => Math.min(1, Math.exp(-((c - 2) ** 2) / 4) * 0.82 + Math.exp(-((c - 8) ** 2) / 7) * 0.34 + (r >= 4 && c >= 1 && c <= 5 ? 0.3 : 0) + ((r * 7 + c * 3) % 5) * 0.015), '#E4572E', { labelW: 70 }) +
      text('Πρόταση προγράμματος για την Παρασκευή', 28, 800, undefined, 'margin:40px 0 18px') +
      people.map(([n, parts]) => row(`<b style="width:130px;font-size:21px">${n}</b><div style="position:relative;flex:1;height:52px;background:#F2F3F8;border-radius:12px">${parts.map(([from, to, c]) => `<div style="position:absolute;left:${(from / 11) * 100}%;width:${((to - from) / 11) * 100}%;top:0;bottom:0;background:${c};border-radius:12px;color:#fff;font-size:18px;font-weight:700;display:flex;align-items:center;padding-left:16px">${hours[from]}:00 με ${hours[Math.min(to, 10)]}:00</div>`).join('')}</div>`, 'margin-bottom:14px')).join(''), 40))
  },

  'work-pricing': () => {
    const b = BRANDS.kyma_sailing
    const mid = [42, 45, 44, 47, 52, 58, 63, 61, 55, 50, 54, 62, 66, 64]
    return backdrop('#D8EEF2', '#BDE1E9') + window_('times.kyma-sailing.example', pad(row(`${lockup(b, 'Κύμα', b.bg, 52)}<span style="flex:1"></span>${chip('Μεγανήσι', b.bg, '#fff', 20)} ${chip('Σπηλιές Λευκάδας', '#EEF4F6', b.bg, 20)} ${chip('Ηλιοβασίλεμα', '#EEF4F6', b.bg, 20)}`, 'gap:8px;margin-bottom:30px') +
      row(`${stat('63 €', 'πρόταση για Σάββατο 15/8', b.bg)}${stat('± 6 €', 'περιθώριο λάθους', b.accent, 'margin-left:70px')}${stat('96%', 'αναμενόμενη πληρότητα', '#172033', 'margin-left:70px')}`, 'margin-bottom:30px;align-items:flex-start') +
      lines(1300, 400, [{ values: mid, color: b.accent, width: 6, dots: true }], { band: { low: mid.map((v, i) => v - 3 - (i % 4)), high: mid.map((v, i) => v + 4 + ((i + 2) % 4)), color: 'rgba(255,107,74,.18)' } }) +
      `<div style="margin-top:34px">${table(['Ημέρα', 'Πρόταση', 'Εύρος', 'Θέσεις', ''], [['Παρ 14/8', '<b>58 €</b>', '53 με 64 €', '19 / 24', chip('Εγκρίθηκε', '#E2F4EA', '#12603F', 17)], ['Σάβ 15/8', '<b>63 €</b>', '57 με 69 €', '23 / 24', chip('Προς έγκριση', '#FFEBD9', '#B25400', 17)], ['Κυρ 16/8', '<b>61 €</b>', '54 με 67 €', '21 / 24', chip('Προς έγκριση', '#FFEBD9', '#B25400', 17)]], [1.4, 1, 1.4, 1, 1.2], { size: 22, pad: 18 })}</div>`, 40))
  },

  'work-hives': () => {
    const b = BRANDS.thymari_meli
    const field = art.hiveField(990, 950, 11)
    return backdrop(b.bg, b.panel) + window_('drone.thymari.example', `<div style="position:relative;width:990px;height:950px;overflow:hidden">${field.picture}${field.hives.map((h) => `<div style="position:absolute;left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px;border:4px solid #D9FF4F;border-radius:7px"></div><div style="position:absolute;left:${h.x}px;top:${h.y - 27}px;background:#D9FF4F;color:#1E2610;font-size:15px;font-weight:800;padding:2px 7px;border-radius:5px">${Math.round(h.score * 100)}%</div>`).join('')}</div>` +
      at(990, 0, 390, 950, pad(heading('Θέση Ζάκρος', 'Πτήση 21 Νοεμβρίου', 30) + text(String(field.hives.length), 150, 800, b.accent, 'line-height:1;margin-top:30px') + text('κυψέλες εντοπίστηκαν', 24, 700, undefined, 'margin-bottom:34px') +
        [['Βεβαιότητα πάνω από 95%', field.hives.filter((h) => h.score >= 0.95).length, green], ['Από 90% έως 95%', field.hives.filter((h) => h.score >= 0.9 && h.score < 0.95).length, '#8AAA1E'], ['Για έλεγχο με το μάτι', field.hives.filter((h) => h.score < 0.9).length, amber]].map(([n, v, c]) => row(`${dot(16, c)}<span style="margin-left:14px">${n}</span><span style="flex:1"></span><b style="font-size:28px">${v}</b>`, `font-size:19px;padding:20px 0;border-bottom:1.5px solid ${rule}`)).join('') + `<div style="margin-top:40px">${button(`${icon('Download', 24, '#fff')}Εξαγωγή αναφοράς`, '#2A1F0C', '#fff', 22)}</div>`, 34), 'background:#fff'))
  },

  'work-routes': () => {
    const b = BRANDS.orizon_metaforiki
    const field = (label, value, sure) => `<div style="border:3px solid ${sure ? rule : amber};background:${sure ? '#fff' : '#FFF6E6'};border-radius:16px;padding:16px 22px;margin-bottom:16px">${row(`<div style="flex:1">${text(label, 17, 600, muted)}${text(value, 26, 800)}</div>${sure ? check(green, 40) : icon('TriangleAlert', 40, '#C07A0B')}`)}</div>`
    return backdrop('#FFE7D3', '#FFD3AE') + window_('dromologia.orizon-logistics.example', sidebar(250, 950, b.bg, lockup(b, 'ΟΡΙΖΩΝ', '#fff', 44), [['Inbox', 'Εισερχόμενα'], ['Route', 'Δρομολόγια'], ['Truck', 'Στόλος'], ['Users', 'Πελάτες']], 0, '#fff', b.accent) +
      at(250, 0, 520, 950, pad(heading('Email της ημέρας', '14 παραγγελίες', 28) + `<div style="margin-top:26px;background:#fff;border:3px solid ${b.accent};border-radius:20px;padding:28px;font-size:23px;line-height:1.65">Καλημέρα σας,<br>χρειαζόμαστε φόρτωση <mark style="background:#DDF5E8">την Τρίτη το πρωί</mark> από <mark style="background:#DDF5E8">ΒΙΠΕ Σίνδου</mark>, <mark style="background:#FFE9BD">περίπου 12 παλέτες</mark>, προς <mark style="background:#DDF5E8">Βέροια</mark>.<br>Ευχαριστούμε</div>` + ['Αποθήκη Κιλκίς: επιστροφή κενών', 'Παραγγελία 4471 προς Κοζάνη'].map((s) => `<div style="margin-top:16px;background:#fff;border-radius:18px;padding:22px 26px">${text(s, 21, 700)}${text('Διαβάστηκε, χωρίς εκκρεμότητες', 17, 500, muted)}</div>`).join(''), 30), 'background:#F4F5F8') +
      at(770, 0, 610, 950, pad(heading('Τι διαβάστηκε', 'Τα κίτρινα περιμένουν άνθρωπο', 30) + `<div style="margin-top:26px">${field('Ημέρα φόρτωσης', 'Τρίτη 8 Δεκεμβρίου', true)}${field('Σημείο παραλαβής', 'ΒΙΠΕ Σίνδου', true)}${field('Ποσότητα', '12 παλέτες (περίπου)', false)}${field('Προορισμός', 'Βέροια', true)}${field('Βάρος', 'Δεν αναφέρεται', false)}</div>` + `<div style="margin-top:30px">${button(`${icon('Check', 28, '#fff')}Καταχώριση στο δρομολόγιο`, b.accent, '#fff', 25)}</div>`, 38)))
  },

  'work-mydata': () => {
    const box = (x, y, w, h, c) => at(x, y, w, h, '', `border:4px solid ${c};border-radius:8px;background:${c}18`)
    const bar = (x, y, w, h = 14) => at(x, y, w, h, '', 'border-radius:7px;background:#C9CCD3')
    const paper = card(110, 150, 620, 900, at(50, 46, 300, 40, '<b style="font-size:30px">ΤΙΜΟΛΟΓΙΟ ΠΩΛΗΣΗΣ</b>') + bar(50, 112, 250) + bar(50, 140, 190) + at(390, 108, 180, 44, '<span style="font-size:24px;font-weight:700">Αρ. 004871</span>') + at(390, 150, 180, 30, '<span style="font-size:20px">27/11/2026</span>') +
      at(50, 220, 520, 30, '<span style="font-size:19px">ΑΦΜ εκδότη: 099••••12</span>') + bar(50, 264, 330) + [0, 1, 2, 3, 4].map((i) => bar(50, 356 + i * 54, 270 - (i % 3) * 36) + bar(390, 356 + i * 54, 60) + bar(496, 356 + i * 54, 74)).join('') +
      at(50, 322, 520, 3, '', 'background:#172033') + at(50, 640, 520, 3, '', 'background:#172033') + at(300, 670, 270, 120, row('<span>Καθαρή αξία</span><span style="flex:1"></span><span>412,00</span>', 'font-size:21px') + row('<span>ΦΠΑ 13%</span><span style="flex:1"></span><span>53,56</span>', 'font-size:21px;margin-top:10px') + row('<b>Σύνολο</b><span style="flex:1"></span><b style="font-size:30px">465,56</b>', 'font-size:23px;margin-top:12px')) +
      box(378, 98, 200, 92, '#1E9E6A') + box(38, 210, 330, 46, '#1E9E6A') + box(288, 660, 296, 130, '#2F6FE0'), 'transform:rotate(-2deg);border-radius:6px')
    const line = (l, v, c) => row(`<span style="color:${muted};width:190px">${l}</span><b style="font-size:27px">${v}</b><span style="flex:1"></span>${chip(c, c === '99%' || c === '98%' ? '#E2F4EA' : '#FFF0D2', c === '99%' || c === '98%' ? '#12603F' : '#8A5B00', 17)}`, `font-size:20px;height:74px;border-bottom:1.5px solid ${rule}`)
    return backdrop('#1F5C4A', '#2B735E') + paper + card(800, 170, 690, 860, pad(row(`${tile('ScanText', '#E2F4EA', '#12603F', 64, 18)}<div style="margin-left:18px">${heading('Αναγνωρίστηκε', 'Έλεγξε και ενέκρινε', 32)}</div>`, 'margin-bottom:22px') + line('Αριθμός', '004871', '99%') + line('Ημερομηνία', '27/11/2026', '99%') + line('ΑΦΜ', '099••••12', '98%') + line('Καθαρή αξία', '412,00 €', '98%') + line('ΦΠΑ', '53,56 €', '99%') + line('Κατηγορία', 'Υλικά συσκευασίας', '74%') +
      row(`<div style="flex:1">${button(`${icon('Send', 24, '#fff')}Έγκριση και αποστολή`, green, '#fff', 24)}</div><div style="width:180px;margin-left:16px">${button('Αργότερα', '#EEF0F4', '#3A4256', 24)}</div>`, 'margin-top:40px') + text('Στο myDATA φεύγουν μόνο όσα εγκρίνονται.', 19, 500, muted, 'margin-top:20px;text-align:center'), 40))
  },

  'work-training': () => {
    const flag = (n, x, y) => at(x, y, 64, 64, `<div style="width:64px;height:64px;border-radius:50%;background:#FFB000;color:#241046;font-size:32px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 6px #fff,0 14px 26px rgba(0,0,0,.3)">${n}</div>`)
    return backdrop('#2A1458', '#3C1F78') + card(100, 160, 820, 880, pad(row(`${tile('Mail', '#EFE8FF', '#4A25A0', 64, 18)}<div style="margin-left:18px">${heading('Ο λογαριασμός σας θα κλείσει', 'support@bank-asfaleia.co', 29)}</div>`, 'margin-bottom:34px') +
      `<div style="font-size:27px;line-height:1.8">Αγαπητέ πελάτη,<br>εντοπίσαμε ύποπτη δραστηριότητα. Αν δεν επιβεβαιώσετε τα στοιχεία σας <mark style="background:#FFE3A3;padding:3px 6px">σήμερα</mark>, ο λογαριασμός θα απενεργοποιηθεί.</div>` +
      `<div style="margin:40px 0 18px;width:430px">${button('Επιβεβαίωση στοιχείων', '#1547A8', '#fff', 26)}</div>` + `<span style="display:inline-block;font-size:20px;background:#1B1E24;color:#fff;border-radius:10px;padding:10px 18px">http://trapeza-login.verify-gr.top</span>` +
      row(`${icon('Paperclip', 30, red)}<b style="font-size:23px;margin-left:14px">odigies.zip</b>`, `margin-top:42px;border:3px dashed ${red};border-radius:16px;padding:22px`), 46)) +
      flag(1, 780, 200) + flag(2, 800, 450) + flag(3, 610, 640) + flag(4, 410, 810) +
      card(980, 200, 520, 800, pad(heading('Πριν πατήσεις', 'Τέσσερις έλεγχοι, μισό λεπτό', 36) + [['Ποιος το στέλνει πραγματικά;', 'Διάβασε όλη τη διεύθυνση'], ['Σε βιάζει;', 'Η πίεση χρόνου είναι σήμα'], ['Πού οδηγεί ο σύνδεσμος;', 'Πέρασε από πάνω, χωρίς κλικ'], ['Περίμενες το συνημμένο;', 'Αν όχι, δεν το ανοίγεις']].map(([t, s], i) => row(`<span style="flex:none;width:56px;height:56px;border-radius:50%;background:#FFB000;color:#241046;font-size:28px;font-weight:800;display:flex;align-items:center;justify-content:center">${i + 1}</span><div style="margin-left:20px">${text(t, 25, 800)}${text(s, 20, 500, muted)}</div>`, `padding:30px 0;border-bottom:1.5px solid ${rule}`)).join(''), 42))
  },

  'work-audit': () => {
    const b = BRANDS.eleni_anagnostopoulou
    const cells = [[amber, red, red], [green, amber, red], [green, green, amber]]
    const dots = { '0,2': ['1', '2'], '0,1': ['3'], '1,1': ['4'], '2,0': ['5'], '1,0': ['6'] }
    const matrix = `<div style="display:grid;grid-template-columns:repeat(3,140px);gap:10px">${cells.map((r, i) => r.map((c, j) => `<div style="height:118px;border-radius:16px;background:${c}2E;display:flex;align-items:center;justify-content:center;gap:8px">${(dots[`${i},${j}`] || []).map((n) => `<span style="width:46px;height:46px;border-radius:50%;background:${c};color:#fff;font-weight:800;font-size:22px;display:flex;align-items:center;justify-content:center">${n}</span>`).join('')}</div>`).join('')).join('')}</div>`
    return backdrop(b.deep, '#1B554C') + card(100, 130, 640, 940, pad(text('Έκθεση ελέγχου ασφάλειας', 38, 800, b.deep) + text('Οδοντιατρείο, Πάτρα', 22, 500, muted, 'margin:6px 0 40px') + text('Πιθανότητα προς επίπτωση', 22, 700, undefined, 'margin-bottom:18px') + matrix + row(`${stat('2', 'υψηλοί', red)}${stat('2', 'μέτριοι', amber, 'margin-left:54px')}${stat('2', 'χαμηλοί', green, 'margin-left:54px')}`, 'margin-top:50px'), 52), 'border-radius:8px;transform:rotate(-1.5deg)') +
      card(800, 170, 700, 880, pad(heading('Τι να γίνει πρώτα', 'Με σειρά προτεραιότητας και απλά λόγια', 32) + [['1', 'Κοινός κωδικός στη γραμματεία', 'Ξεχωριστός λογαριασμός ανά άτομο', red], ['2', 'Αντίγραφα χωρίς κρυπτογράφηση', 'Ενεργοποίηση και φύλαξη κλειδιού', red], ['3', 'Λογαριασμός πρώην συνεργάτη', 'Απενεργοποίηση σήμερα', amber], ['4', 'Εκτυπώσεις σε κοινό χώρο', 'Μεταφορά του εκτυπωτή', amber], ['5', 'Οθόνη χωρίς κλείδωμα', 'Κλείδωμα στα 5 λεπτά', green]].map(([n, t, s, c]) => item(`<span style="flex:none;width:54px;height:54px;border-radius:50%;background:${c};color:#fff;font-weight:800;font-size:25px;display:flex;align-items:center;justify-content:center">${n}</span>`, t, s, '', 'padding:28px 0')).join(''), 44))
  },

  'work-migration': () => {
    const steps = [['Καθρέφτης της βάσης', 'Συγχρονισμός σε πραγματικό χρόνο', true], ['Νέο περιβάλλον με Terraform', 'Ίδιες ρυθμίσεις, από κώδικα', true], ['Δοκιμή με 5% της κίνησης', 'Σύγκριση σφαλμάτων και χρόνων', true], ['Μεταφορά στο 100%', 'Αλλαγή DNS με χαμηλό TTL', false], ['Απόσυρση του παλιού', 'Μετά από 14 ήσυχες ημέρες', false]]
    return backdrop('#17263F', '#21385C') + window_('runbook.example/metafora', pad(row(`${heading('Σχέδιο μεταφοράς', 'Κάθε βήμα έχει τρόπο να γυρίσει πίσω', 42)}<span style="flex:1"></span>${chip(`${dot(14, green)}Διακοπή μέχρι τώρα: 0 λεπτά`, '#E2F4EA', '#12603F', 22)}`, 'margin-bottom:34px') +
      steps.map(([t, s, done], i) => row(`<div style="position:relative;flex:none">${done ? check(green, 66) : `<span style="display:flex;width:66px;height:66px;border-radius:50%;border:5px solid ${i === 3 ? '#FF8A1F' : '#D3D9E3'};align-items:center;justify-content:center;font-size:26px;font-weight:800;color:${i === 3 ? '#FF8A1F' : '#9AA3B5'}">${i + 1}</span>`}${i < 4 ? `<div style="position:absolute;left:30px;top:66px;width:6px;height:72px;background:${done ? green : '#E3E7EF'}"></div>` : ''}</div><div style="margin-left:30px;width:560px">${text(t, 29, 800)}${text(s, 20, 500, muted)}</div><span style="flex:1"></span><div style="display:flex;align-items:center;gap:12px;border:3px dashed ${i === 3 ? '#FF8A1F' : '#C9D0DD'};background:${i === 3 ? '#FFF2E4' : '#fff'};border-radius:16px;padding:18px 24px;width:430px;font-size:20px;font-weight:600">${icon('Undo2', 28, i === 3 ? '#C46200' : muted)}${['Διακοπή συγχρονισμού', 'Διαγραφή του νέου', 'Κίνηση 0% στο νέο', 'DNS πίσω σε 5 λεπτά', 'Επαναφορά στιγμιοτύπου'][i]}</div>`, 'height:138px;align-items:flex-start')).join(''), 44))
  },

  'work-monitoring': () => {
    const panel = (x, y, w, h, title, value, unit, color, series) => at(x, y, w, h, pad(text(title, 24, 600, '#9FB0CF') + row(`<b style="font-size:104px;color:${color};line-height:1.1">${value}</b><span style="font-size:30px;color:#9FB0CF;margin-left:12px">${unit}</span>`, 'align-items:baseline;margin-bottom:14px') + lines(w - 64, h - 232, [{ values: series, color, width: 5, fill: `${color}26` }], { grid: '#223152', rows: 3 }), 32), 'background:#16213A;border-radius:24px')
    return backdrop('#070D1A', '#101C36') + window_('monitor.example', panel(30, 30, 648, 440, 'Σφάλματα στα αιτήματα', '0,2', '%', '#35D083', [3, 4, 3, 5, 4, 3, 4, 2, 3, 3, 2, 2]) + panel(702, 30, 648, 440, 'Χρόνος απόκρισης (p95)', '182', 'ms', '#5AB4FF', [150, 162, 158, 171, 166, 180, 238, 214, 190, 185, 178, 182]) +
      panel(30, 494, 648, 426, 'Χώρος στη βάση', '81', '%', '#FFB341', [62, 64, 65, 67, 70, 71, 73, 74, 76, 78, 80, 81]) + at(702, 494, 648, 426, pad(text('Τι θα σε ξυπνήσει', 24, 600, '#9FB0CF', 'margin-bottom:12px') + [['Σφάλματα πάνω από 2% για 5 λεπτά', true], ['Απόκριση πάνω από 800 ms', true], ['Χώρος στη βάση πάνω από 85%', true], ['Αντίγραφο ασφαλείας που απέτυχε', true]].map(([n]) => row(`${icon('BellRing', 28, '#FF8A4C')}<span style="margin-left:18px">${n}</span>`, 'font-size:23px;color:#E7EDFA;height:70px;border-bottom:1.5px solid #26355A')).join(''), 32), 'background:#16213A;border-radius:24px'), { bg: '#0D1528', bar: '#DFE4EE' })
  },

  'work-booking': () => {
    const b = BRANDS.kyma_sailing
    const trip = (name, time, price, active) => `<div style="border:4px solid ${active ? b.accent : '#E5EDF0'};border-radius:22px;padding:18px 22px;margin-bottom:16px">${row(`<div style="flex:1">${text(name, 24, 800)}${text(time, 18, 500, muted)}</div><b style="font-size:28px">${price}</b>`)}</div>`
    const step = (n, t, x) => at(x, 1076, 420, 50, `<div style="text-align:center;font-size:32px;font-weight:700;color:${b.bg}">${n}. ${t}</div>`)
    return backdrop('#E2F2F5', '#C9E7ED') +
      phone(100, 160, 420, 890, art.seaScene(396, 250) + pad(text('Πού πάμε;', 36, 800, b.bg, 'margin-bottom:20px') + trip('Μεγανήσι', '7 ώρες', '45 €', true) + trip('Σπηλιές', '4 ώρες', '32 €') + trip('Ηλιοβασίλεμα', '3 ώρες', '28 €'), 26)) +
      phone(590, 160, 420, 890, pad(heading('Πότε και πόσοι;', 'Μεγανήσι', 30) + `<div style="margin:30px 0">${calendar(344, { first: 5, days: 31, marked: [15], soft: [14, 16, 21, 22], accent: b.accent, tint: '#E2F0F3', size: 19, cellH: 48 })}</div>` + row(`<b style="font-size:25px">Άτομα</b><span style="flex:1"></span>${tile('Minus', '#EEF3F5', b.bg, 56)}<b style="font-size:34px;margin:0 26px">2</b>${tile('Plus', b.bg, '#fff', 56)}`, `padding:20px 0;border-top:1.5px solid ${rule};margin-bottom:28px`) + button('Συνέχεια, 90 €', b.accent, '#fff', 26), 26)) +
      phone(1080, 160, 420, 890, pad(`<div style="text-align:center;margin-top:30px">${check(green, 120)}${text('Κλείσατε!', 44, 800, b.bg, 'margin:26px 0 6px')}${text('Σάββατο 15 Αυγούστου, 09:30', 22, 500, muted)}<div style="display:flex;justify-content:center;margin:36px 0">${qr(220, 57, '#0B3C5D')}</div></div>` + item(tile('MapPin', '#E2F0F3', b.bg, 52), 'Λιμάνι Νυδριού', 'Προβλήτα 2', icon('Navigation', 26, b.accent)), 26)) +
      step(1, 'Εκδρομή', 100) + step(2, 'Ημέρα', 590) + step(3, 'Εισιτήριο', 1080)
  },

  'work-pharmacy': () => {
    const b = BRANDS.nikos_karagiannis
    const product = (name, sub, price, c, g) => row(`<span style="flex:none;width:96px;height:96px;border-radius:18px;background:${c};display:flex;align-items:center;justify-content:center">${icon(g, 54, b.deep, 1.5)}</span><div style="flex:1;margin-left:18px">${text(name, 23, 800)}${text(sub, 17, 500, muted)}${text(price, 27, 800, b.accent)}</div>${tile('Plus', b.accent, '#fff', 46, 23)}`, `padding:17px 0;border-bottom:1.5px solid ${rule}`)
    const head = row(`${mark(b, 40, b.accent, b.accent, '#fff')}<b style="margin-left:10px;font-size:22px;color:${b.deep}">Φαρμακείο Καραγιάννη</b>`, 'margin-bottom:22px')
    return backdrop(b.bg, b.panel) +
      phone(100, 190, 420, 890, pad(head + row(`${icon('Search', 28, muted)}<span style="margin-left:14px">αντηλιακό</span>`, `border:3px solid ${b.deep};border-radius:18px;padding:17px 20px;font-size:24px;margin-bottom:12px`) + product('Αντηλιακό SPF50', 'Πρόσωπο, 50 ml', '15,40 €', '#FFE8C2', 'Sun') + product('Αντηλιακό παιδικό', 'Σπρέι, 200 ml', '17,90 €', '#DDEBFF', 'SprayCan') + product('After sun', 'Τζελ αλόης, 150 ml', '8,60 €', '#DFF2DC', 'Leaf') + product('Stick χειλιών', 'SPF30', '5,20 €', '#FBE0E6', 'Smile'), 28)) +
      phone(590, 110, 420, 920, `<div style="height:380px;background:#FFE8C2;display:flex;align-items:center;justify-content:center">${icon('Sun', 230, b.deep, 0.9)}</div>` + pad(heading('Αντηλιακό SPF50', 'Λεπτόρρευστο, χωρίς άρωμα', 33) + text('15,40 €', 54, 800, b.accent, 'margin:20px 0') + row(chip('Σε απόθεμα', '#E2F4EA', '#12603F', 19) + chip('Παραλαβή σήμερα', '#EEF0F4', '#3A4256', 19), 'gap:10px;margin-bottom:34px') + button('Στο καλάθι', b.deep, '#fff', 27), 30)) +
      phone(1080, 190, 420, 890, pad(head + heading('Πληρωμή', '2 προϊόντα', 32) + item(tile('Store', b.panel, b.deep, 56), 'Παραλαβή από το φαρμακείο', 'Ερμού 41, Βόλος', check(b.accent, 36), 'margin-top:14px') + item(tile('CreditCard', b.panel, b.deep, 56), 'Κάρτα •••• 7731', '', check(b.accent, 36)) + [['Προϊόντα', '24,00 €'], ['Μεταφορικά', '0,00 €']].map(([l, v]) => row(`<span style="color:${muted}">${l}</span><span style="flex:1"></span><b>${v}</b>`, 'font-size:23px;margin-top:22px')).join('') + row('<b>Σύνολο</b><span style="flex:1"></span><b style="font-size:44px">24,00 €</b>', 'font-size:28px;margin:30px 0 34px') + button('Ολοκλήρωση', b.accent, '#fff', 27), 28))
  },

  'work-coffee': () => {
    const b = BRANDS.alesto_kafekopteio
    const spec = [['Αιθιοπία', '#8E3B2A', 'γιασεμί, περγαμόντο', '1.950 μ.'], ['Κολομβία', '#1F3B35', 'καραμέλα, κεράσι', '1.750 μ.'], ['Βραζιλία', '#C27A1E', 'σοκολάτα, καρύδι', '1.100 μ.']]
    return backdrop('#E8D9C4', '') + at(0, 820, 1600, 380, '', 'background:#B98F68') + at(0, 820, 1600, 16, '', 'background:#9C7350') +
      spec.map(([o, c, n], i) => at(160 + i * 460, i === 1 ? 180 : 262, 360, 580, art.bag(b, i === 1 ? 400 : 360, o, c, n), 'filter:drop-shadow(0 34px 30px rgba(60,32,10,.35))')).join('') +
      spec.map(([o, c, , h], i) => card(160 + i * 460, 880, 360, 200, row(`<div style="width:22px;height:200px;background:${c}"></div><div style="flex:1;padding:0 24px">${text(o, 36, 700, '#2B1A12', "font-family:'Brygada 1918'")}${text(`Υψόμετρο ${h}`, 19, 500, muted, 'margin:6px 0 14px')}${row([0, 1, 2, 3, 4].map((d) => dot(20, d < 4 - i ? c : '#E6DED3')).join(''), 'gap:8px')}${text('Οξύτητα', 15, 600, muted, 'margin-top:6px')}</div>`), `border-radius:12px;transform:rotate(${[-3, 1, 3][i]}deg)`)).join('')
  },

  'work-honey': () => {
    const b = BRANDS.thymari_meli
    const crop = (x, y, w, h) => [[x, y, -1, -1], [x + w, y, 1, -1], [x, y + h, -1, 1], [x + w, y + h, 1, 1]].map(([cx, cy, dx, dy]) => at(dx < 0 ? cx - 34 : cx + 10, cy, 24, 2, '', 'background:#172033') + at(cx, dy < 0 ? cy - 34 : cy + 10, 2, 24, '', 'background:#172033')).join('')
    const sheetLabel = (y, name, colour) => at(990, y, 440, 210, `<div style="height:210px;background:${colour};color:#fff;display:flex;align-items:center;justify-content:center;flex-direction:column">${mark(b, 62, '#fff', '#fff', colour)}<div style="font-family:'Piazzolla';font-weight:800;font-size:44px;margin-top:6px">${name}</div><div style="font-size:19px;letter-spacing:1px">Μέλι Σητείας, 450 g</div></div>`) + crop(990, y, 440, 210)
    return backdrop(b.bg, '') + at(0, 880, 900, 320, '', 'background:#2A1F0C') +
      at(40, 440, 260, 440, art.jar(b, 260, 'Θυμαρίσιο', '#C97A12'), 'filter:drop-shadow(0 26px 24px rgba(50,30,0,.4))') + at(290, 370, 300, 510, art.jar(b, 300, 'Πευκόμελο', '#7E3F0C'), 'filter:drop-shadow(0 26px 24px rgba(50,30,0,.4))') + at(580, 440, 260, 440, art.jar(b, 260, 'Ανθόμελο', '#E8AC2B'), 'filter:drop-shadow(0 26px 24px rgba(50,30,0,.4))') +
      card(920, 110, 580, 980, at(34, 928, 520, 30, row([b.accent, '#2A1F0C', '#C97A12', '#7E3F0C', '#E8AC2B'].map((c) => `<span style="width:40px;height:22px;background:${c}"></span>`).join('') + '<span style="flex:1"></span><span style="font-size:16px;color:#7A8499">Φύλλο 1 από 1, 3 ετικέτες</span>', 'gap:4px')), 'border-radius:6px') +
      sheetLabel(190, 'Θυμαρίσιο', '#6B4A8C') + sheetLabel(480, 'Πευκόμελο', '#3E5B34') + sheetLabel(770, 'Ανθόμελο', '#B4541A')
  },
}

/** Portfolio body (1600x1200) for one image name of the merged seed data. */
function portfolioHtml(name) {
  if (!WORKS[name]) throw new Error(`no portfolio screen for ${name}`)
  return `<div style="position:relative;width:1600px;height:1200px;overflow:hidden;color:#172033">${WORKS[name]()}</div>`
}

module.exports = { portfolioHtml, WORKS }

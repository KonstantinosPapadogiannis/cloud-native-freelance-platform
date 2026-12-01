// Vector illustrations used by the posters and the portfolio screens.
const { svg, rng } = require('./kit.cjs')
const { mark } = require('./brands.cjs')

const label = (x, y, value, size, color, font, weight = 700, extra = '') =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="'${font}'" font-size="${size}" font-weight="${weight}" fill="${color}" ${extra}>${value}</text>`

const place = (b, x, y, size, main, accent, background) =>
  `<g transform="translate(${x} ${y})">${mark(b, size, main, accent, background)}</g>`

function jar(b, w, name, honey, band = '#2A1F0C') {
  const id = `h${honey.slice(1)}`
  return svg(w, w * 1.5, `<g transform="scale(${w / 200})">
    <defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${honey}"/><stop offset=".45" stop-color="${honey}" stop-opacity=".82"/><stop offset="1" stop-color="${honey}"/></linearGradient></defs>
    <ellipse cx="100" cy="288" rx="86" ry="9" fill="#000" opacity=".18"/>
    <rect x="42" y="8" width="116" height="40" rx="9" fill="${band}"/><path d="M46 20h108M46 34h108" stroke="#fff" stroke-opacity=".16" stroke-width="3"/>
    <path d="M50 48h100v12c22 8 34 22 34 46v152c0 20-14 30-34 30H50c-20 0-34-10-34-30V106c0-24 12-38 34-46Z" fill="url(#${id})"/>
    <rect x="16" y="130" width="168" height="112" fill="#FFF8E8"/>
    <rect x="16" y="130" width="168" height="8" fill="${band}"/><rect x="16" y="234" width="168" height="8" fill="${band}"/>
    ${place(b, 80, 144, 40, '#2A1F0C', '#6B4A8C', '#FFF8E8')}
    ${label(100, 207, name, 25, '#2A1F0C', 'Piazzolla', 800)}
    ${label(100, 226, 'Σητεία Κρήτης', 11, '#6B5A38', 'Inter', 600)}
    <path d="M32 96c4-14 14-24 28-28" stroke="#fff" stroke-width="9" stroke-linecap="round" fill="none" opacity=".45"/>
    <path d="M30 116v128" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".16"/>
  </g>`)
}

function bag(b, w, origin, color, notes) {
  return svg(w, w * 1.45, `<g transform="scale(${w / 220})">
    <ellipse cx="110" cy="308" rx="96" ry="8" fill="#000" opacity=".22"/>
    <path d="M28 30h164l12 262c0 9-7 14-16 14H32c-9 0-16-5-16-14Z" fill="${color}"/>
    <path d="M28 30h164l1 24H27Z" fill="#000" opacity=".22"/><path d="M28 12h164v20H28Z" fill="${color}"/><path d="M28 12h164v20H28Z" fill="#fff" opacity=".12"/>
    <path d="M44 56l-10 244" stroke="#fff" stroke-width="10" opacity=".09"/>
    <rect x="48" y="92" width="124" height="168" rx="62" fill="#F5E6CC"/>
    ${place(b, 85, 106, 50, '#2B1A12', '#E4572E', '#F5E6CC')}
    ${label(110, 182, 'Αλεστό', 28, '#2B1A12', 'Brygada 1918', 700)}
    <path d="M78 193h64" stroke="#E4572E" stroke-width="2.5"/>
    ${label(110, 218, origin, 17, '#2B1A12', 'Inter', 700)}
    ${label(110, 233, notes, 9, '#6B4A36', 'Inter', 500)}
    ${label(110, 285, '250 g', 13, '#F5E6CC', 'Inter', 600)}
  </g>`)
}

function bottle(w, top, label1, label2) {
  return svg(w, w * 2.6, `<g transform="scale(${w / 200})">
    <ellipse cx="100" cy="505" rx="78" ry="9" fill="#000" opacity=".3"/>
    <rect x="74" y="6" width="52" height="42" rx="6" fill="#C9A227"/><path d="M80 8v38M92 8v38M108 8v38M120 8v38" stroke="#8F7016" stroke-width="2"/>
    <path d="M80 48h40v74c0 26 48 42 48 90v262c0 18-12 28-30 28H62c-18 0-30-10-30-28V212c0-48 48-64 48-90Z" fill="${top}"/>
    <path d="M46 214c4-34 40-50 44-84" stroke="#E6F0B8" stroke-width="7" stroke-linecap="round" fill="none" opacity=".35"/>
    <path d="M48 240v210" stroke="#E6F0B8" stroke-width="7" stroke-linecap="round" opacity=".2"/>
    <rect x="32" y="250" width="136" height="188" fill="#F4EFDD"/>
    <path d="M32 262h136M32 426h136" stroke="#C9A227" stroke-width="3"/>
    <g fill="#5A6B24"><ellipse cx="86" cy="291" rx="20" ry="8" transform="rotate(-28 86 291)"/><ellipse cx="114" cy="291" rx="20" ry="8" transform="rotate(28 114 291)"/><circle cx="100" cy="305" r="8" fill="#2E3319"/></g>
    ${label(100, 338, 'ΚΑΛΑΜΑΤΑ', 19, '#2E3319', 'Literata', 700, 'letter-spacing="2"')}
    ${label(100, 362, label1, 11.5, '#2E3319', 'Inter', 600)}
    ${label(100, 378, label2, 11.5, '#2E3319', 'Inter', 600)}
    ${label(100, 412, '500 ml', 12, '#6A6246', 'Inter', 600)}
  </g>`)
}

function leaves(w, h, seed, colour = '#8C9A4A') {
  const r = rng(seed)
  let out = ''
  for (let i = 0; i < 4; i++) {
    const x = r() * w * 0.8
    const y = r() * h * 0.8 + 40
    out += `<path d="M${x} ${y} q ${w * 0.18} ${-60 - r() * 60} ${w * 0.42} ${-30 - r() * 80}" stroke="#6E6A3A" stroke-width="5" fill="none"/>`
    for (let j = 1; j < 8; j++) {
      const lx = x + j * w * 0.052
      const ly = y - j * 15 - r() * 26
      out += `<ellipse cx="${lx}" cy="${ly}" rx="34" ry="9" transform="rotate(${j % 2 ? -52 : 18} ${lx} ${ly})" fill="${colour}" opacity="${0.55 + r() * 0.4}"/>`
      if (j % 3 === 0) out += `<ellipse cx="${lx + 8}" cy="${ly + 20}" rx="10" ry="13" fill="#3A2E3F"/>`
    }
  }
  return svg(w, h, out)
}

function seaScene(w, h, { sky = '#BFE7F2', far = '#5FA8C4', sea = '#1B6E96', deep = '#0B3C5D', boat = true, sun = '#FFD27A', island = '#6D8F6A' } = {}) {
  const wave = (y, color, amp) => {
    let d = `M0 ${y}`
    for (let x = 0; x < w; x += w / 6) d += ` q ${w / 24} ${-amp} ${w / 12} 0 t ${w / 12} 0`
    return `<path d="${d} V ${h} H 0 Z" fill="${color}"/>`
  }
  const s = h / 300
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${sky}"/><circle cx="${w * 0.8}" cy="${h * 0.24}" r="${h * 0.12}" fill="${sun}"/>
    <path d="M0 ${h * 0.56} C ${w * 0.12} ${h * 0.34}, ${w * 0.26} ${h * 0.4}, ${w * 0.36} ${h * 0.56} Z" fill="${island}"/>
    <path d="M${w * 0.6} ${h * 0.56} C ${w * 0.74} ${h * 0.42}, ${w * 0.86} ${h * 0.46}, ${w} ${h * 0.5} V ${h * 0.56} Z" fill="${island}" opacity=".75"/>
    ${wave(h * 0.56, far, 4)}${wave(h * 0.72, sea, 8)}
    ${boat ? `<g transform="translate(${w * 0.46} ${h * 0.72}) scale(${s})"><path d="M2 -132C46 -96 62 -54 62 -18H2Z" fill="#fff"/><path d="M-8 -112C-34 -80 -46 -48 -48 -18H-8Z" fill="#FF6B4A"/><path d="M-3 -140V-8" stroke="#4A3626" stroke-width="5"/><path d="M-66 -10H76L52 22H-44Z" fill="#fff"/><path d="M-58 0H68L62 8H-52Z" fill="#0B3C5D"/></g>` : ''}
    ${wave(h * 0.88, deep, 9)}`)
}

function mountains(w, h, { sky = '#DCE8E4', back = '#8FA79A', front = '#4F6B5C', ground = '#38503F', house = true, trail = false, sunX = 0.16 } = {}) {
  const s = h / 280
  const stones = (() => {
    const r = rng(11)
    let out = ''
    for (let y = 0; y < 66; y += 11) for (let x = (y / 11) % 2 ? 0 : -10; x < 130; x += 22) out += `<rect x="${Math.max(0, x)}" y="${y}" width="${Math.min(20, 130 - Math.max(0, x))}" height="9" rx="3" fill="${['#C9BBA0', '#B9A98C', '#D8CBB1'][Math.floor(r() * 3)]}"/>`
    return out
  })()
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${sky}"/><circle cx="${w * sunX}" cy="${h * 0.2}" r="${h * 0.09}" fill="#F2C77D"/>
    <path d="M0 ${h * 0.68}L${w * 0.22} ${h * 0.28}L${w * 0.38} ${h * 0.55}L${w * 0.62} ${h * 0.14}L${w * 0.86} ${h * 0.54}L${w} ${h * 0.4}V${h}H0Z" fill="${back}"/>
    <path d="M${w * 0.545} ${h * 0.27}L${w * 0.62} ${h * 0.14}L${w * 0.69} ${h * 0.265}L${w * 0.645} ${h * 0.245}L${w * 0.615} ${h * 0.28}L${w * 0.58} ${h * 0.25}Z" fill="#fff"/>
    <path d="M0 ${h * 0.72}C${w * 0.2} ${h * 0.56},${w * 0.34} ${h * 0.82},${w * 0.56} ${h * 0.7}S${w * 0.86} ${h * 0.58},${w} ${h * 0.68}V${h}H0Z" fill="${front}"/>
    <path d="M0 ${h * 0.88}C${w * 0.3} ${h * 0.78},${w * 0.7} ${h * 0.96},${w} ${h * 0.84}V${h}H0Z" fill="${ground}"/>
    ${[0.06, 0.11, 0.16, 0.9, 0.95].map((x, i) => `<path d="M${w * x} ${h * (0.9 - (i % 2) * 0.05)}l${14 * s} ${-44 * s}l${14 * s} ${44 * s}Z" fill="#22362A"/>`).join('')}
    ${trail ? `<path d="M${w * 0.2} ${h}C${w * 0.34} ${h * 0.86},${w * 0.24} ${h * 0.8},${w * 0.44} ${h * 0.74}S${w * 0.5} ${h * 0.66},${w * 0.6} ${h * 0.62}" fill="none" stroke="#F3E3C0" stroke-width="${5 * s}" stroke-dasharray="${2 * s} ${11 * s}" stroke-linecap="round"/>` : ''}
    ${house ? `<g transform="translate(${w * 0.55} ${h * 0.52}) scale(${s})"><svg width="130" height="66" overflow="visible">${stones}</svg><path d="M-12 3L65 -42L142 3Z" fill="#5B3B2E"/><path d="M98 -26v-22h14v31" fill="#8A6A55"/><rect x="52" y="28" width="26" height="38" rx="13" fill="#4A3222"/><rect x="14" y="18" width="22" height="22" rx="3" fill="#F7C96B"/><rect x="94" y="18" width="22" height="22" rx="3" fill="#F7C96B"/><path d="M25 18v22M14 29h22M105 18v22M94 29h22" stroke="#5B3B2E" stroke-width="2.5"/></g>` : ''}`)
}

/** A building elevation for the architecture office. */
function building(w, h, variant) {
  const sky = ['#D9E3E8', '#EADFD2', '#DDE6DA', '#E6E1EA'][variant % 4]
  const wall = ['#F7F5EF', '#C8643F', '#B9B4A8', '#2F3438'][variant % 4]
  const glass = ['#33556B', '#2E3E46', '#4C6E7A', '#E8B76A'][variant % 4]
  const base = h * 0.84
  let shape = ''
  if (variant % 4 === 0) shape = `<rect x="${w * 0.14}" y="${h * 0.4}" width="${w * 0.58}" height="${base - h * 0.4}" fill="${wall}"/><rect x="${w * 0.34}" y="${h * 0.2}" width="${w * 0.52}" height="${h * 0.24}" fill="#E4E0D6"/><rect x="${w * 0.4}" y="${h * 0.25}" width="${w * 0.4}" height="${h * 0.14}" fill="${glass}"/><rect x="${w * 0.2}" y="${h * 0.52}" width="${w * 0.26}" height="${base - h * 0.52}" fill="${glass}"/><rect x="${w * 0.54}" y="${h * 0.54}" width="${w * 0.1}" height="${h * 0.14}" fill="${glass}"/>`
  if (variant % 4 === 1) shape = `<path d="M${w * 0.18} ${base}V${h * 0.36}L${w * 0.46} ${h * 0.16}L${w * 0.74} ${h * 0.36}V${base}Z" fill="${wall}"/>${[0.28, 0.43, 0.58].map((x) => `<path d="M${w * x} ${h * 0.62}v${-h * 0.14}a${w * 0.045} ${w * 0.045} 0 0 1 ${w * 0.09} 0v${h * 0.14}Z" fill="${glass}"/>`).join('')}<rect x="${w * 0.41}" y="${h * 0.68}" width="${w * 0.12}" height="${base - h * 0.68}" fill="${glass}"/>`
  if (variant % 4 === 2) shape = `<rect x="${w * 0.12}" y="${h * 0.24}" width="${w * 0.76}" height="${base - h * 0.24}" fill="${wall}"/>${Array.from({ length: 18 }, (_, i) => `<rect x="${w * (0.17 + (i % 6) * 0.115)}" y="${h * (0.31 + Math.floor(i / 6) * 0.17)}" width="${w * 0.08}" height="${h * 0.11}" fill="${glass}"/>`).join('')}`
  if (variant % 4 === 3) shape = `<rect x="${w * 0.3}" y="${h * 0.12}" width="${w * 0.4}" height="${base - h * 0.12}" fill="${wall}"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${w * (0.34 + (i % 2) * 0.17)}" y="${h * (0.17 + Math.floor(i / 2) * 0.105)}" width="${w * 0.15}" height="${h * 0.07}" fill="${i % 5 === 0 ? '#F5D08A' : '#6F8794'}"/>`).join('')}`
  const tree = (x, r) => `<circle cx="${x}" cy="${base - r * 1.5}" r="${r}" fill="#6E8B62"/><path d="M${x} ${base}v${-r * 1.2}" stroke="#4C3D2C" stroke-width="3"/>`
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${sky}"/>${shape}<rect y="${base}" width="${w}" height="${h - base}" fill="#A9A294"/>${tree(w * 0.08, h * 0.08)}${tree(w * 0.91, h * 0.11)}`)
}

// Four layouts, so a row of plans never shows the same drawing twice. Coordinates are shares of the frame.
const BOX = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]
const PLANS = [
  { outline: BOX, walls: [[[0.4, 0], [0.4, 1]], [[0, 0.52], [0.4, 0.52]], [[0.74, 1], [0.74, 0.58], [1, 0.58]]],
    room: [0.4, 0, 0.6, 0.58], blocks: [[0.06, 0.1, 0.18, 0.28], [0.06, 0.64, 0.18, 0.24], [0.48, 0.74, 0.16, 0.14]], tables: [[0.7, 0.28, 0.11]], doors: [[0.4, 0.18], [0.4, 0.66]] },
  { outline: [[0, 0], [0.58, 0], [0.58, 0.44], [1, 0.44], [1, 1], [0, 1], [0, 0]], walls: [[[0.3, 0], [0.3, 0.62]], [[0, 0.62], [0.58, 0.62]], [[0.58, 0.44], [0.58, 1]]],
    room: [0.58, 0.44, 0.42, 0.56], blocks: [[0.05, 0.1, 0.16, 0.2], [0.39, 0.1, 0.11, 0.34], [0.66, 0.82, 0.24, 0.1], [0.07, 0.74, 0.26, 0.13]], tables: [[0.79, 0.62, 0.09]], doors: [[0.3, 0.26], [0.58, 0.68]] },
  { outline: BOX, walls: [[[0, 0.42], [1, 0.42]], [[0.33, 0], [0.33, 0.42]], [[0.66, 0], [0.66, 0.42]]],
    room: [0, 0.42, 1, 0.58], blocks: [0.08, 0.3, 0.52].flatMap((x) => [[x, 0.55, 0.14, 0.12], [x, 0.77, 0.14, 0.12]]), tables: [[0.84, 0.72, 0.13]], doors: [[0.1, 0.42], [0.43, 0.42], [0.76, 0.42]] },
  { outline: BOX, walls: [[[0.32, 0.26], [0.68, 0.26], [0.68, 0.76], [0.32, 0.76], [0.32, 0.26]], [[0.32, 0], [0.32, 0.26]], [[0.68, 0.76], [0.68, 1]], [[0, 0.76], [0.32, 0.76]], [[0.68, 0.26], [1, 0.26]]],
    room: [0.32, 0.26, 0.36, 0.5], blocks: [[0.05, 0.12, 0.18, 0.3], [0.77, 0.42, 0.17, 0.36], [0.4, 0.84, 0.2, 0.1], [0.42, 0.06, 0.2, 0.1]], tables: [[0.5, 0.51, 0.13]], doors: [[0.32, 0.4], [0.68, 0.8]] },
]
function floorplan(w, h, seed, ink = '#1B1B1B', accent = '#D7372F') {
  const plan = PLANS[seed % PLANS.length]
  const X = (f) => 14 + f * (w - 28)
  const Y = (f) => 14 + f * (h - 28)
  const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x)} ${Y(y)}`).join('')
  const rect = ([x, y, rw, rh], extra) => `<rect x="${X(x)}" y="${Y(y)}" width="${rw * (w - 28)}" height="${rh * (h - 28)}" ${extra}/>`
  return svg(w, h, `<rect width="${w}" height="${h}" fill="#FBFAF6"/>${rect(plan.room, `fill="${accent}" opacity=".13"`)}
    <g stroke="${ink}" fill="none"><path d="${path(plan.outline)}" stroke-width="4"/><path d="${plan.walls.map(path).join('')}" stroke-width="3"/>
    ${plan.doors.map(([x, y]) => `<path d="M${X(x)} ${Y(y)}h20a20 20 0 0 1 -20 20Z" stroke-width="1.5" fill="#FBFAF6"/>`).join('')}
    ${plan.blocks.map((b) => rect(b, 'stroke-width="1.5"')).join('')}
    ${plan.tables.map(([x, y, r]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${r * h * 0.6}" stroke-width="1.5"/>`).join('')}</g>`)
}

function tshirt(b, w, color, main, accent) {
  return svg(w, w, `<g transform="scale(${w / 200})"><path d="M62 22L28 38 6 80l32 18 10-16v100h104V82l10 16 32-18-22-42-34-16c-6 14-20 22-38 22S68 36 62 22Z" fill="${color}"/><path d="M62 22c6 14 20 22 38 22s32-8 38-22" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="4"/>${place(b, 70, 64, 60, main, accent, color)}${label(100, 144, 'ΚΥΜΑ', 20, main, 'Comfortaa', 700, 'letter-spacing="3"')}</g>`)
}

function boatSide(b, w, hull = '#fff') {
  return svg(w, w * 0.72, `<g transform="scale(${w / 600})">
    <path d="M300 20C420 100 470 200 478 292H300Z" fill="#fff"/><path d="M280 62C204 136 164 216 156 292H280Z" fill="#DDEBF0"/><path d="M290 10V318" stroke="#5A4534" stroke-width="9"/>
    <path d="M42 306H566L500 388H110Z" fill="${hull}"/><path d="M60 328H548L536 343H72Z" fill="#FF6B4A"/><path d="M110 388H500L488 400H122Z" fill="#072B43"/>
    ${place(b, 188, 338, 52, '#0B3C5D', '#FF6B4A', hull)}<text x="250" y="376" font-family="'Comfortaa'" font-weight="700" font-size="30" fill="#0B3C5D">Κύμα</text>
    <path d="M0 404q38-22 75 0t75 0 75 0 75 0 75 0 75 0 75 0 75 0v28H0Z" fill="#1B7AA3" opacity=".9"/></g>`)
}

/** A person stretching, drawn with thick rounded limbs. */
function figure(w, h, skin = '#F2C39B', top = '#F4A261', legs = '#0B544E', bg = '#D7EFE9') {
  const s = h / 240
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${bg}"/><g transform="translate(${w / 2 - 120 * s} 0) scale(${s})" stroke-linecap="round" fill="none">
    <rect x="18" y="208" width="204" height="14" rx="7" fill="#9CCFC2"/>
    <path d="M112 150L70 204M128 150l46 54" stroke="${legs}" stroke-width="22"/><path d="M120 150L116 92" stroke="${top}" stroke-width="34"/>
    <path d="M112 98L70 70 82 30M124 98l44-30 8-44" stroke="${skin}" stroke-width="15"/><circle cx="116" cy="54" r="21" fill="${skin}"/><path d="M96 48c2-26 38-30 42-4-14-6-28-6-42 4Z" fill="#4A2E22"/></g>`)
}

/** A field seen from above with rows of hives; returns the picture and where each hive sits. */
function hiveField(w, h, seed = 5) {
  const r = rng(seed)
  let ground = `<rect width="${w}" height="${h}" fill="#8B8A4E"/>`
  for (let i = 0; i < 240; i++) ground += `<circle cx="${r() * w}" cy="${r() * h}" r="${3 + r() * 17}" fill="${['#6F7A3A', '#A09A5C', '#7C7240', '#59682F', '#B1A06A'][Math.floor(r() * 5)]}" opacity="${0.45 + r() * 0.5}"/>`
  ground += `<path d="M-10 ${h * 0.86}C${w * 0.3} ${h * 0.7},${w * 0.5} ${h * 0.98},${w + 10} ${h * 0.72}" stroke="#C9B890" stroke-width="30" fill="none"/>`
  const hives = []
  for (let line = 0; line < 3; line++) {
    for (let i = 0; i < 6; i++) {
      const x = w * 0.1 + i * w * 0.137 + (r() - 0.5) * 18 + line * 14
      const y = h * 0.14 + line * h * 0.215 + (r() - 0.5) * 18
      const size = w * 0.058
      const color = ['#F4F1E6', '#5B87B8', '#E8C14A'][Math.floor(r() * 3)]
      ground += `<rect x="${x + 6}" y="${y + 7}" width="${size}" height="${size * 0.82}" rx="3" fill="#000" opacity=".28"/><rect x="${x}" y="${y}" width="${size}" height="${size * 0.82}" rx="3" fill="${color}"/><path d="M${x + 4} ${y + size * 0.41}h${size - 8}" stroke="#000" stroke-opacity=".22" stroke-width="2"/>`
      hives.push({ x: x - 5, y: y - 5, w: size + 10, h: size * 0.82 + 10, score: 0.88 + r() * 0.11 })
    }
  }
  return { picture: svg(w, h, ground), hives }
}

/** A truck facing the gate camera; the plate box is returned for the detection frame. */
function gateTruck(w, h, plate = 'ΝΕΡ 4821') {
  const s = h / 400
  const x = w / 2 - 170 * s
  const picture = svg(w, h, `<rect width="${w}" height="${h}" fill="#5C6670"/><rect y="${h * 0.62}" width="${w}" height="${h * 0.38}" fill="#3D434B"/>
    <path d="M${w * 0.04} ${h * 0.62}V${h * 0.16}H${w * 0.2}V${h * 0.62}M${w * 0.8} ${h * 0.62}V${h * 0.16}H${w * 0.96}V${h * 0.62}" fill="#737E89"/>
    <path d="M${w * 0.42} ${h}L${w * 0.48} ${h * 0.66}M${w * 0.7} ${h}L${w * 0.56} ${h * 0.66}" stroke="#E9C46A" stroke-width="6" stroke-dasharray="26 18"/>
    <g transform="translate(${x} ${h * 0.1}) scale(${s})"><rect x="14" y="0" width="312" height="80" rx="10" fill="#C9D1DA"/><rect x="0" y="56" width="340" height="238" rx="26" fill="#E8611A"/><rect x="24" y="80" width="292" height="96" rx="14" fill="#223348"/><path d="M42 94L110 164M70 90l50 52" stroke="#fff" stroke-width="7" opacity=".16"/><path d="M170 80v96" stroke="#E8611A" stroke-width="7"/><rect x="-16" y="96" width="14" height="54" rx="6" fill="#1B222C"/><rect x="342" y="96" width="14" height="54" rx="6" fill="#1B222C"/><rect x="60" y="196" width="220" height="44" rx="8" fill="#B84A10"/><path d="M72 208h196M72 220h196M72 231h196" stroke="#7E3109" stroke-width="4"/><circle cx="40" cy="262" r="15" fill="#FFF3C4"/><circle cx="300" cy="262" r="15" fill="#FFF3C4"/><rect x="22" y="288" width="64" height="56" rx="14" fill="#14181E"/><rect x="254" y="288" width="64" height="56" rx="14" fill="#14181E"/><rect x="104" y="254" width="132" height="34" rx="5" fill="#fff"/><rect x="104" y="254" width="16" height="34" rx="3" fill="#1B4FB3"/><text x="178" y="278" text-anchor="middle" font-family="'Fira Sans Condensed'" font-weight="800" font-size="23" fill="#111">${plate}</text></g>`)
  return { picture, plate: { x: x + 98 * s, y: h * 0.1 + 248 * s, w: 144 * s, h: 46 * s } }
}

module.exports = { jar, bag, bottle, leaves, seaScene, mountains, building, floorplan, tshirt, boatSide, figure, hiveField, gateTruck }

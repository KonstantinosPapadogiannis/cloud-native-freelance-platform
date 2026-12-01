// Drawing helpers shared by the demo posters and portfolio screens. Everything returns an HTML string.
const path = require('node:path')
const { createRequire } = require('node:module')

const front = createRequire(path.resolve(__dirname, '../../../frontend/package.json'))
const React = front('react')
const { renderToStaticMarkup } = front('react-dom/server')
const lucide = front('lucide-react')

function icon(name, size = 24, color = 'currentColor', stroke = 2) {
  const Icon = lucide[name]
  if (!Icon) throw new Error(`unknown icon ${name}`)
  return renderToStaticMarkup(React.createElement(Icon, { size, color, strokeWidth: stroke }))
}

/** Deterministic pseudo-random numbers, so a rerun draws the same picture. */
function rng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const at = (x, y, w, h, inner = '', style = '') =>
  `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${style}">${inner}</div>`

const card = (x, y, w, h, inner = '', style = '') =>
  at(x, y, w, h, inner, `background:#fff;color:#172033;border-radius:22px;overflow:hidden;box-shadow:0 34px 60px -26px rgba(8,12,24,.45),0 6px 18px rgba(8,12,24,.12);${style}`)

const text = (value, size, weight = 500, color = 'inherit', extra = '') =>
  `<div style="font-size:${size}px;font-weight:${weight};color:${color};line-height:1.25;${extra}">${value}</div>`

const chip = (label, bg, fg, size = 17, extra = '') =>
  `<span style="display:inline-flex;align-items:center;gap:7px;padding:${size * 0.35}px ${size * 0.75}px;border-radius:999px;background:${bg};color:${fg};font-size:${size}px;font-weight:600;white-space:nowrap;${extra}">${label}</span>`

const button = (label, bg, fg = '#fff', size = 20, extra = '') =>
  `<div style="display:flex;align-items:center;justify-content:center;gap:10px;padding:${size * 0.7}px ${size}px;border-radius:${size * 0.6}px;background:${bg};color:${fg};font-size:${size}px;font-weight:700;${extra}">${label}</div>`

const dot = (size, color, extra = '') =>
  `<span style="display:inline-block;width:${size}px;height:${size}px;border-radius:50%;background:${color};flex:none;${extra}"></span>`

const tile = (name, bg, fg, size = 48, radius = 14) =>
  `<span style="display:inline-flex;flex:none;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:${radius}px;background:${bg};">${icon(name, size * 0.52, fg, 2.2)}</span>`

const row = (inner, extra = '') => `<div style="display:flex;align-items:center;${extra}">${inner}</div>`

/** Rows of cells; `widths` are flex weights. */
function table(head, rows, widths, { size = 18, pad = 14, line = '#E8EBF1', headColor = '#7A8499' } = {}) {
  const cells = (values, style) =>
    row(values.map((v, i) => `<div style="flex:${widths[i]} 1 0;min-width:0;white-space:nowrap;overflow:hidden">${v}</div>`).join(''), `gap:12px;${style}`)
  return cells(head, `font-size:${size - 4}px;color:${headColor};font-weight:600;padding:0 0 ${pad * 0.7}px;border-bottom:1.5px solid ${line}`) +
    rows.map((values) => cells(values, `font-size:${size}px;padding:${pad}px 0;border-bottom:1.5px solid ${line}`)).join('')
}

/** Traffic-light window chrome with an address bar. */
function browser(x, y, w, h, url, body, { bar = '#EEF0F4', bg = '#fff' } = {}) {
  const head = row(
    ['#FF5F57', '#FEBC2E', '#28C840'].map((c) => dot(13, c)).join('') +
    `<div style="margin-left:16px;flex:1;max-width:62%;background:#fff;border-radius:9px;font-size:15px;color:#6B7387;padding:6px 14px;display:flex;gap:8px;align-items:center">${icon('Lock', 13, '#8A93A6')}${url}</div>`,
    `gap:8px;height:50px;padding:0 18px;background:${bar}`)
  return card(x, y, w, h, head + `<div style="position:relative;width:${w}px;height:${h - 50}px;background:${bg};overflow:hidden">${body}</div>`, 'border-radius:18px')
}

/** A phone; `body` is laid out in the screen, which is (w - 24) wide and (h - 24) tall. */
function phone(x, y, w, h, body, { bg = '#fff', tilt = 0, ink = '#172033' } = {}) {
  const status = row(`<b style="font-size:15px">9:41</b><span style="flex:1"></span>${icon('Signal', 16, ink)}${icon('BatteryFull', 20, ink)}`, 'gap:7px;height:44px;padding:0 28px')
  return at(x, y, w, h,
    `<div style="position:absolute;inset:0;border-radius:${w * 0.16}px;background:#0C0E12;box-shadow:inset 0 0 0 2px #3A3F4A,0 40px 70px -28px rgba(5,8,16,.6)"></div>` +
    `<div style="position:absolute;inset:12px;border-radius:${w * 0.16 - 11}px;background:${bg};color:${ink};overflow:hidden">${status}${body}</div>` +
    `<div style="position:absolute;left:50%;top:21px;width:${w * 0.27}px;height:26px;margin-left:-${w * 0.135}px;border-radius:20px;background:#0C0E12"></div>`,
    tilt ? `transform:rotate(${tilt}deg)` : '')
}

const svg = (w, h, inner, extra = '') =>
  `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;${extra}">${inner}</svg>`

function bars(w, h, values, { color, hi = -1, hiColor, labels, ink = '#7A8499', gap = 0.34, radius = 7, top = 10 } = {}) {
  const base = h - (labels ? 30 : 0)
  const max = Math.max(...values)
  const step = w / values.length
  return svg(w, h, values.map((v, i) => {
    const height = Math.max(6, (v / max) * (base - top))
    const x = i * step + (step * gap) / 2
    return `<rect x="${x}" y="${base - height}" width="${step * (1 - gap)}" height="${height}" rx="${radius}" fill="${i === hi ? hiColor : color}"/>` +
      (labels ? `<text x="${i * step + step / 2}" y="${h - 8}" text-anchor="middle" font-size="15" fill="${ink}" font-family="Inter">${labels[i]}</text>` : '')
  }).join(''))
}

function lines(w, h, series, { grid = '#E8EBF1', rows = 4, labels, ink = '#7A8499', band, min, max } = {}) {
  const all = series.flatMap((s) => s.values.filter((v) => v !== null)).concat(band ? [...band.low, ...band.high].filter((v) => v !== null) : [])
  const lo = min ?? Math.min(...all) * 0.86
  const hi = max ?? Math.max(...all) * 1.08
  const base = h - (labels ? 28 : 4)
  const count = series[0].values.length
  const px = (i) => 4 + (i * (w - 8)) / (count - 1)
  const py = (v) => base - ((v - lo) / (hi - lo)) * (base - 6)
  let out = ''
  for (let i = 0; i <= rows; i++) out += `<line x1="0" x2="${w}" y1="${6 + (i * (base - 6)) / rows}" y2="${6 + (i * (base - 6)) / rows}" stroke="${grid}" stroke-width="1.5"/>`
  if (band) {
    const idx = band.low.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0)
    out += `<polygon points="${idx.map((i) => `${px(i)},${py(band.high[i])}`).concat(idx.reverse().map((i) => `${px(i)},${py(band.low[i])}`)).join(' ')}" fill="${band.color}"/>`
  }
  for (const s of series) {
    const pts = s.values.map((v, i) => (v === null ? null : [px(i), py(v)])).filter(Boolean)
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')
    if (s.fill) out += `<path d="${d} L${pts.at(-1)[0]},${base} L${pts[0][0]},${base} Z" fill="${s.fill}"/>`
    out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 4}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="9 9"' : ''}/>`
    if (s.dots) out += pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="#fff" stroke="${s.color}" stroke-width="3"/>`).join('')
  }
  if (labels) out += labels.map((l, i) => `<text x="${(i + 0.5) * (w / labels.length)}" y="${h - 6}" text-anchor="middle" font-size="15" fill="${ink}" font-family="Inter">${l}</text>`).join('')
  return svg(w, h, out)
}

function heatmap(w, h, rowLabels, colLabels, value, color, { ink = '#7A8499', labelW = 46 } = {}) {
  const cw = (w - labelW) / colLabels.length
  const ch = (h - 26) / rowLabels.length
  let out = ''
  rowLabels.forEach((label, r) => {
    out += `<text x="0" y="${r * ch + ch / 2 + 5}" font-size="14" fill="${ink}" font-family="Inter">${label}</text>`
    colLabels.forEach((_, c) => {
      out += `<rect x="${labelW + c * cw + 2}" y="${r * ch + 2}" width="${cw - 4}" height="${ch - 4}" rx="6" fill="${color}" fill-opacity="${(0.07 + 0.93 * value(r, c)).toFixed(3)}"/>`
    })
  })
  colLabels.forEach((label, c) => { out += `<text x="${labelW + c * cw + cw / 2}" y="${h - 6}" text-anchor="middle" font-size="13" fill="${ink}" font-family="Inter">${label}</text>` })
  return svg(w, h, out)
}

function donut(size, parts, thickness = 26) {
  const r = (size - thickness) / 2
  const c = 2 * Math.PI * r
  const total = parts.reduce((s, p) => s + p.value, 0)
  let offset = 0
  return svg(size, size, parts.map((p) => {
    const length = (p.value / total) * c
    const out = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="${thickness}" stroke-dasharray="${Math.max(0, length - 3)} ${c}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`
    offset += length
    return out
  }).join(''))
}

/** A stylised street map. `route` is a list of [x, y] fractions of the box. */
function map(w, h, { seed = 1, land = '#E9EEF2', road = '#fff', block = '#DCE4EA', water = '#BFDDEB', park = '#CFE6C8', route, color = '#FF7A1A', coast = false, dashed = false } = {}) {
  const r = rng(seed)
  let out = `<rect width="${w}" height="${h}" fill="${land}"/>`
  for (let i = 0; i < 26; i++) out += `<rect x="${r() * w}" y="${r() * h}" width="${30 + r() * 80}" height="${24 + r() * 60}" rx="8" fill="${r() > 0.82 ? park : block}" transform="rotate(${(r() - 0.5) * 24} ${w / 2} ${h / 2})"/>`
  if (coast) out += `<path d="M0 ${h * 0.8} C ${w * 0.25} ${h * 0.68}, ${w * 0.42} ${h * 0.96}, ${w * 0.66} ${h * 0.82} S ${w * 0.9} ${h * 0.7}, ${w} ${h * 0.76} V ${h} H0 Z" fill="${water}"/>`
  for (let i = 0; i < 7; i++) {
    const y = (i + 0.5) * (h / 7) + (r() - 0.5) * 30
    out += `<path d="M-20 ${y} C ${w * 0.3} ${y + (r() - 0.5) * 110}, ${w * 0.65} ${y + (r() - 0.5) * 110}, ${w + 20} ${y + (r() - 0.5) * 90}" fill="none" stroke="${road}" stroke-width="${i % 3 === 0 ? 15 : 7}"/>`
  }
  for (let i = 0; i < 6; i++) {
    const x = (i + 0.5) * (w / 6) + (r() - 0.5) * 40
    out += `<path d="M${x} -20 C ${x + (r() - 0.5) * 120} ${h * 0.35}, ${x + (r() - 0.5) * 120} ${h * 0.7}, ${x + (r() - 0.5) * 80} ${h + 20}" fill="none" stroke="${road}" stroke-width="${i % 3 === 1 ? 14 : 6}"/>`
  }
  if (route) {
    const pts = route.map(([x, y]) => [x * w, y * h])
    let d = `M${pts[0]}`
    for (let i = 1; i < pts.length; i++) d += ` Q ${(pts[i - 1][0] + pts[i][0]) / 2 + 26} ${(pts[i - 1][1] + pts[i][1]) / 2 - 22}, ${pts[i]}`
    out += `<path d="${d}" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" ${dashed ? 'stroke-dasharray="4 16"' : ''}/>`
    const end = pts.at(-1)
    out += `<circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="12" fill="#fff" stroke="${color}" stroke-width="6"/><circle cx="${end[0]}" cy="${end[1]}" r="14" fill="${color}" stroke="#fff" stroke-width="5"/>`
  }
  return svg(w, h, out)
}

const pin = (x, y, name, bg, size = 54) =>
  at(x - size / 2, y - size / 2, size, size, `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;background:${bg};box-shadow:0 0 0 5px #fff,0 10px 20px rgba(0,0,0,.3)">${icon(name, size * 0.52, '#fff', 2.3)}</div>`)

/** A QR-like pattern. It encodes nothing on purpose. */
function qr(size, seed = 7, color = '#111', bg = '#fff') {
  const n = 25
  const cell = size / n
  const r = rng(seed)
  const finder = (x, y) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8)
  let out = `<rect width="${size}" height="${size}" fill="${bg}"/>`
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!finder(x, y) && r() > 0.52) out += `<rect x="${x * cell}" y="${y * cell}" width="${cell + 0.4}" height="${cell + 0.4}" fill="${color}"/>`
  for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    out += `<rect x="${x * cell + cell / 2}" y="${y * cell + cell / 2}" width="${cell * 6}" height="${cell * 6}" rx="${cell}" fill="none" stroke="${color}" stroke-width="${cell}"/><rect x="${(x + 2) * cell}" y="${(y + 2) * cell}" width="${cell * 3}" height="${cell * 3}" rx="${cell * 0.5}" fill="${color}"/>`
  }
  return svg(size, size, out)
}

/** A month grid; `marked` days get the accent colour, `soft` days a tint. */
function calendar(w, { first = 1, days = 31, marked = [], soft = [], accent, tint, size = 17, ink = '#172033', cellH = 40 } = {}) {
  const heads = ['Δε', 'Τρ', 'Τε', 'Πε', 'Πα', 'Σα', 'Κυ']
  const cell = (inner, style = '') => `<div style="height:${cellH}px;display:flex;align-items:center;justify-content:center;border-radius:10px;font-size:${size}px;${style}">${inner}</div>`
  let out = heads.map((d) => cell(d, `color:#8A93A6;font-weight:600;font-size:${size - 3}px`)).join('')
  for (let i = 0; i < first; i++) out += cell('')
  for (let d = 1; d <= days; d++) {
    out += cell(d, marked.includes(d) ? `background:${accent};color:#fff;font-weight:700` : soft.includes(d) ? `background:${tint};color:${ink};font-weight:600` : `color:${ink}`)
  }
  return `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;width:${w}px">${out}</div>`
}

const progress = (w, share, color, h = 12, track = '#E8EBF1') =>
  `<div style="width:${w}px;height:${h}px;border-radius:${h}px;background:${track};overflow:hidden"><div style="width:${share * 100}%;height:100%;background:${color};border-radius:${h}px"></div></div>`

const toggle = (on, color) =>
  `<span style="display:inline-block;position:relative;width:54px;height:31px;border-radius:31px;background:${on ? color : '#CBD2DE'};flex:none"><span style="position:absolute;top:3px;left:${on ? 26 : 3}px;width:25px;height:25px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.25)"></span></span>`

const check = (color, size = 30) =>
  `<span style="display:inline-flex;flex:none;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:50%;background:${color}">${icon('Check', size * 0.66, '#fff', 3.4)}</span>`

module.exports = { icon, rng, at, card, text, chip, button, dot, tile, row, table, browser, phone, svg, bars, lines, heatmap, donut, map, pin, qr, calendar, progress, toggle, check }

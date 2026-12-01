#!/usr/bin/env node
// Renders the generated demo artwork (history job posters, portfolio screens, business logos) into seed-assets/
// and records it in manifest.json. Needs the frontend dependencies, a Playwright Chromium and Google Fonts access.
//
//   node scripts/dev/render_demo_art.cjs [--only poster-h01,work-garage,logo-alesto]
//   python3 scripts/dev/prepare_seed_images.py
//
// Asset folder: ERGOHUB_ASSETS, default <repo>/seed-assets.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { createRequire } = require('node:module')

const repo = path.resolve(__dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'frontend/package.json'))('playwright')
const { BRANDS, mark } = require('./demo_art/brands.cjs')
const { posterHtml } = require('./demo_art/posters.cjs')
const { portfolioHtml, WORKS } = require('./demo_art/portfolio.cjs')

const ASSETS = process.env.ERGOHUB_ASSETS || path.join(repo, 'seed-assets')

// Family and the weights each one is drawn in; every family must cover Greek.
const FONTS = {
  'Inter': [400, 500, 600, 700, 800], 'Sofia Sans Extra Condensed': [500, 600, 900], 'Manrope': [500, 600, 800],
  'Fira Sans Extra Condensed': [500, 900], 'Literata': [500, 600, 700], 'Inter Tight': [500, 600, 800],
  'Geologica': [500, 600, 700], 'Commissioner': [500, 600, 800], 'Brygada 1918': [500, 600, 700],
  'Comfortaa': [500, 600, 700], 'Alegreya': [500, 600, 800], 'Ubuntu': [500, 700], 'Piazzolla': [500, 600, 800],
  'Fira Sans Condensed': [500, 600, 700, 800], 'M PLUS Rounded 1c': [500, 700, 800], 'Jura': [500, 600, 700],
}
const ITALIC = 'Fira Sans Extra Condensed'

function fontUrl() {
  const families = Object.entries(FONTS).map(([name, weights]) => {
    const axis = name === ITALIC
      ? `ital,wght@${[0, 1].flatMap((i) => weights.map((w) => `${i},${w}`)).join(';')}`
      : `wght@${weights.join(';')}`
    return `family=${name.replaceAll(' ', '+')}:${axis}`
  })
  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=block`
}

function jobs() {
  const data = JSON.parse(execFileSync('python3', [path.join(__dirname, 'seed_history.py')], { maxBuffer: 1 << 26 }))
  const posters = data.projects.filter((p) => /^poster-h\d+$/.test(p.poster || '')).map((p) => ({
    name: p.poster, role: 'project-poster', width: 1600, height: 900,
    html: () => posterHtml(Number(p.poster.slice('poster-h'.length)), p),
  }))
  const portfolio = data.portfolio.filter((item) => WORKS[item.image]).map((item) => ({
    name: item.image, role: 'portfolio', width: 1600, height: 1200, html: () => portfolioHtml(item.image),
  }))
  const logos = Object.values(BRANDS).length && Object.entries(BRANDS).filter(([, b]) => b.mark).map(([, b]) => {
    const [bg, main, accent] = b.logo
    return {
      name: `logo-${b.mark}`, role: 'client-logo', width: 512, height: 512,
      html: () => `<div style="width:512px;height:512px;background:${bg};display:flex;align-items:center;justify-content:center">${mark(b, 330, main, accent, bg)}</div>`,
    }
  })
  const missing = data.portfolio.filter((item) => item.image.startsWith('work-') && !WORKS[item.image])
  if (missing.length) throw new Error(`no portfolio screen for ${missing.map((m) => m.image)}`)
  return [...posters, ...portfolio, ...logos]
}

// Shrinks each poster headline until every line and the whole text column fit.
function fitHeadline() {
  const title = document.querySelector('[data-fit]')
  if (!title) return []
  const column = document.querySelector('[data-copy]')
  const body = column.firstElementChild
  const content = () => [...body.children].reduce((sum, c) => {
    const style = getComputedStyle(c)
    return sum + c.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
  }, 0)
  const lines = [...title.querySelectorAll('[data-fit-line]')]
  const tooBig = () => lines.some((l) => l.offsetWidth > column.clientWidth) || content() > body.clientHeight
  let size = Number(title.dataset.fit)
  title.style.fontSize = `${size}px`
  while (size > 60 && tooBig()) title.style.fontSize = `${(size -= 2)}px`
  return tooBig() ? ['headline does not fit'] : []
}

async function main() {
  const flag = process.argv.indexOf('--only')
  const only = flag > -1 ? new Set(process.argv[flag + 1].split(',')) : null
  const selected = jobs().filter((j) => !only || only.has(j.name))
  if (!selected.length) throw new Error('nothing selected')

  fs.mkdirSync(ASSETS, { recursive: true })
  const manifestPath = path.join(ASSETS, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

  const browser = await chromium.launch()
  const problems = []
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 })
    page.on('pageerror', (e) => problems.push(e.message))
    await page.setContent(`<!doctype html><html lang="el"><head><meta charset="utf-8"><link rel="stylesheet" href="${fontUrl()}"><style>*{box-sizing:border-box;margin:0}body{font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}mark{color:inherit}</style></head><body></body></html>`, { waitUntil: 'networkidle' })
    const unloaded = await page.evaluate(async (fonts) => {
      const failed = []
      for (const [family, weights] of Object.entries(fonts)) {
        for (const weight of weights) {
          const faces = await document.fonts.load(`${weight} 32px "${family}"`, 'Αβγδ Abcd 123')
          if (!faces.length) failed.push(`${family} ${weight}`)
        }
      }
      await document.fonts.load('italic 900 32px "Fira Sans Extra Condensed"', 'Αβγδ')
      return failed
    }, FONTS)
    if (unloaded.length) throw new Error(`fonts not loaded: ${unloaded.join(', ')}`)

    for (const job of selected) {
      await page.setViewportSize({ width: job.width, height: job.height })
      await page.evaluate((html) => { document.body.innerHTML = html }, job.html())
      await page.evaluate(() => document.fonts.ready)
      for (const issue of await page.evaluate(fitHeadline)) problems.push(`${job.name}: ${issue}`)
      const file = `${job.name}.png`
      await page.screenshot({ path: path.join(ASSETS, file) })
      const data = fs.readFileSync(path.join(ASSETS, file))
      const entry = {
        file, role: job.role, mapping: job.name, original: 'scripts/dev/render_demo_art.cjs',
        resolution: `${job.width * 2}x${job.height * 2}`, bytes: data.length,
        sha256: crypto.createHash('sha256').update(data).digest('hex'), review: 'accepted',
      }
      const index = manifest.findIndex((m) => path.parse(m.file).name === job.name)
      if (index > -1) manifest[index] = entry
      else manifest.push(entry)
    }
  } finally {
    await browser.close()
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`${selected.length} images written to ${ASSETS}`)
  if (problems.length) {
    console.error(problems.join('\n'))
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})

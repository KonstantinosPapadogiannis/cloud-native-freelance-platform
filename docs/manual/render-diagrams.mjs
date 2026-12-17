// Renders docs/manual/diagrams/*.mmd to docs/manual/img/*.svg and *.png with Mermaid in headless Chromium.
// Needs `npm i mermaid@11` in a folder given as MERMAID_DIR (default: ./node_modules next to this script's repo root)
// and `npm ci` in frontend/ for Playwright and the fonts. Run from the repository root: node docs/manual/render-diagrams.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const mermaidDir = process.env.MERMAID_DIR ?? here('../../node_modules');
const mermaidJs = readFileSync(join(mermaidDir, 'mermaid/dist/mermaid.min.js'), 'utf8');
const fontCss = ['commissioner-greek-wght-normal', 'commissioner-latin-wght-normal']
  .map((f) => {
    const data = readFileSync(here(`../../frontend/node_modules/@fontsource-variable/commissioner/files/${f}.woff2`)).toString('base64');
    return `@font-face{font-family:Com;src:url(data:font/woff2;base64,${data});font-weight:100 900}`;
  })
  .join('');

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 3 });
await page.setContent(`<style>${fontCss}body{margin:0;background:#F3F0EA}#out{display:inline-block;padding:12px;font-family:Com}</style><div id="out"></div>`);
await page.addScriptTag({ content: mermaidJs });
await page.evaluate(() => document.fonts.load('14px Com'));
await page.evaluate(() =>
  window.mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    fontFamily: 'Com, sans-serif',
    themeVariables: {
      fontSize: '18px', background: '#F3F0EA', primaryColor: '#ffffff', primaryBorderColor: '#141210', primaryTextColor: '#141210',
      lineColor: '#141210', secondaryColor: '#D8F25A', tertiaryColor: '#F3F0EA', noteBkgColor: '#FFE9DF',
      noteBorderColor: '#FF6B35', noteTextColor: '#141210', actorBkg: '#141210', actorTextColor: '#F3F0EA',
      actorBorder: '#141210', signalColor: '#141210', signalTextColor: '#141210', labelBoxBkgColor: '#D8F25A', labelTextColor: '#141210', 
      labelBoxBorderColor: '#141210', loopTextColor: '#141210', activationBkgColor: '#D8F25A',
      altBackground: '#ffffff', classText: '#141210', mainBkg: '#ffffff', nodeBorder: '#141210',
      clusterBkg: '#ffffff', clusterBorder: '#8a847a', titleColor: '#141210', edgeLabelBackground: '#F3F0EA',
    },
    flowchart: { htmlLabels: true, curve: 'basis' },
    sequence: { mirrorActors: false, useMaxWidth: false },
  }),
);

for (const name of readdirSync(here('diagrams')).filter((f) => f.endsWith('.mmd'))) {
  const id = name.replace('.mmd', '');
  const source = readFileSync(here(`diagrams/${name}`), 'utf8');
  const svg = await page.evaluate(async ([i, src]) => {
    const { svg } = await window.mermaid.render(`d-${i}`, src);
    const out = document.getElementById('out');
    out.innerHTML = svg;
    // A width of 100% collapses inside the inline-block, which shrinks the PNG; draw it at its natural size.
    const el = out.querySelector('svg');
    if (el.getAttribute('width') === '100%') el.setAttribute('width', String(el.viewBox.baseVal.width));
    return svg;
  }, [id, source]);
  writeFileSync(here(`img/voice-${id}.svg`), svg);
  await page.locator('#out').screenshot({ path: here(`img/voice-${id}.png`) });
  console.log('rendered', id);
}
await browser.close();

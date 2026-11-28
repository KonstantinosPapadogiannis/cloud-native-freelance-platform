// Builds docs/ErgoHub-Manual.pdf from manual.html. Run from the repository root after
// `npm ci` in frontend/: node docs/manual/build.mjs
// Set CONTACT_EMAIL to print a contact address on the last page.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const file = (path) => fileURLToPath(new URL(path, import.meta.url));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 794, height: 1123 } });
await page.goto(pathToFileURL(file('manual.html')).href, { waitUntil: 'networkidle' });
await page.emulateMedia({ media: 'print' });
await page.evaluate(() => document.fonts.ready);

if (process.env.CONTACT_EMAIL) {
  await page.evaluate((address) => {
    const link = Object.assign(document.createElement('a'), { href: `mailto:${address}`, textContent: address });
    document.getElementById('contact').append('Contact: ', link);
  }, process.env.CONTACT_EMAIL);
}

// Every sheet has a fixed size, so content that does not fit would be cut off silently.
const problems = await page.evaluate(() => {
  const found = [];
  document.querySelectorAll('.page').forEach((sheet, index) => {
    const footer = sheet.querySelector('footer');
    const limit = footer ? footer.getBoundingClientRect().top - 4 : sheet.getBoundingClientRect().bottom;
    const lowest = Math.max(...[...sheet.querySelectorAll(':scope > :not(footer)')]
      .map((el) => el.getBoundingClientRect().bottom));
    if (lowest > limit + 1) found.push(`page ${index + 1} overflows by ${Math.ceil(lowest - limit)}px`);
  });
  document.querySelectorAll('img').forEach((img) => {
    if (!img.naturalWidth) found.push(`missing image ${img.getAttribute('src')}`);
  });
  return found;
});
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
await page.pdf({ path: file('../ErgoHub-Manual.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log('written docs/ErgoHub-Manual.pdf');

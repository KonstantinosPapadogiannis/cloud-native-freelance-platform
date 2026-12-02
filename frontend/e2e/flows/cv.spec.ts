/** A CV on the real stack: previewed before sending, then by the sender and the project's client only. */
import { expect, test, type Page, type Request } from '@playwright/test';
import el from '../../src/i18n/el';
import { buildDocx, externalLink, externalRel, paragraph, picture } from '../support/docx';
import { account, api, signedIn, stamp, watch } from '../support/live';
import { base } from '../support/session';

const t = el.app.cv;
const shots = process.env.E2E_SHOTS;
const EVIL = 'https://evil.example.invalid';
const lines = ['Μαρία Δοκιμαστική', 'Full-stack developer, Αθήνα', 'Εμπειρία: 6 χρόνια σε React και Spring Boot'];

/** Every way a DOCX could try to run script or reach another host. */
const hostileDocx = () =>
  buildDocx({
    body:
      lines.map(paragraph).join('') +
      externalLink('js', 'Σύνδεσμος script') +
      externalLink('web', 'Εξωτερικός σύνδεσμος') +
      picture('img') +
      `<w:p><w:r><w:rPr><w:rFonts w:ascii="x;}&lt;/style&gt;&lt;img src=${EVIL}/font onerror=alert(1)&gt;{background:url(${EVIL}/css)"/></w:rPr><w:t>Γραμματοσειρά</w:t></w:r></w:p>` +
      '<w:altChunk r:id="chunk"/>',
    rels:
      externalRel('js', 'hyperlink', 'javascript:top.__pwned=1') +
      externalRel('web', 'hyperlink', `${EVIL}/link`) +
      externalRel('img', 'image', `${EVIL}/pixel.png`) +
      '<Relationship Id="chunk" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="chunk.html"/>',
    files: { 'word/chunk.html': `<script>top.__pwned=1</script><img src="${EVIL}/chunk.png">` },
  });

const sheet = `<body style="margin:0;padding:64px;font:22px/1.7 sans-serif">${lines.map((l, i) => (i ? `<p>${l}</p>` : `<h1>${l}</h1>`)).join('')}</body>`;

const types = ['docx', 'pdf', 'png'] as const;

test('a CV is previewed and downloaded by those who may see it', async ({ browser, page: blank }) => {
  test.setTimeout(240_000);
  blank.context().setDefaultTimeout(15_000);
  await blank.setViewportSize({ width: 794, height: 1123 });
  await blank.setContent(sheet);
  const files = {
    docx: Buffer.from(await hostileDocx()),
    pdf: await blank.pdf({ format: 'A4' }),
    png: await blank.screenshot(),
  };

  const client = await api(account('client'));
  const admin = await api(account('admin'));
  // The desktop and mobile projects run side by side with one stamp: the titles must differ.
  const title = (type: string) => `E2E ${stamp} βιογραφικό ${type} ${test.info().project.name}.`;
  for (const type of types) {
    const created = await client.post('/api/project/post', {
      data: { title: title(type), description: 'Δοκιμή βιογραφικού', budget: 300, deadline: '2027-06-30' },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    expect(
      (await admin.put(`/api/project/${(await created.json()).id}/approve`, { data: { reason: 'E2E' } })).ok(),
    ).toBeTruthy();
  }

  const freelancer = await signedIn(browser, account('freelancer'));
  freelancer.setDefaultTimeout(15_000);
  const healthy = watch(freelancer);
  const outside = watchOutside(freelancer);
  await freelancer.goto('/freelancer/projects');
  for (const type of types) {
    await freelancer
      .getByRole('searchbox')
      .or(freelancer.getByPlaceholder(el.app.freelancer.findPlaceholder))
      .fill(title(type));
    await freelancer.getByRole('button', { name: el.app.freelancer.apply }).click();
    await freelancer.getByLabel(el.app.freelancer.coverLetter).fill('Καλησπέρα');
    await freelancer
      .getByLabel(el.app.freelancer.cvLabel)
      .locator('visible=false')
      .or(freelancer.locator('input[type=file]'))
      .setInputFiles({ name: `cv.${type}`, mimeType: 'application/octet-stream', buffer: files[type] });

    const uploads: Request[] = [];
    const count = (r: Request) => void (r.method() === 'POST' && uploads.push(r));
    freelancer.on('request', count);
    await freelancer.getByRole('button', { name: t.preview, exact: true }).click();
    await shown(freelancer, `cv.${type}`, type);
    await freelancer.keyboard.press('Escape');
    await expect(freelancer.getByRole('dialog')).toHaveCount(0);
    await expect(freelancer.getByRole('button', { name: t.preview, exact: true })).toBeFocused();
    expect(uploads).toEqual([]);
    freelancer.off('request', count);

    await freelancer.getByRole('button', { name: el.app.freelancer.applySend }).click();
    await expect(freelancer.getByText(el.app.freelancer.applyDone)).toBeVisible();
  }

  // Other flows give the shared freelancer a display name, and the client sees that instead of the username.
  const sender = await api(account('freelancer'));
  const shownAs =
    ((await (await sender.get('/api/me/profile')).json()).displayName as string | null) ||
    account('freelancer').username;
  await sender.dispose();
  const viewers = [
    { who: 'freelancer', page: freelancer, path: '/freelancer/applications', subject: (p: string) => `«${p}»` },
    {
      who: 'client',
      page: await signedIn(browser, account('client')),
      path: '/client/applications',
      subject: (p: string) => `${shownAs}, «${p}»`,
    },
  ];
  for (const { who, page, path, subject } of viewers) {
    const ok = watch(page);
    const out = watchOutside(page);
    await page.goto(path);
    for (const type of types) {
      const name = `cv-${account('freelancer').username}.${type}`;
      for (const theme of ['light', 'dark']) {
        await page.evaluate((value) => localStorage.setItem('ergohub.theme', value), theme);
        await page.reload();
        const open = page.getByRole('button', { name: t.previewFor(subject(title(type))) });
        await open.scrollIntoViewIfNeeded();
        if (shots && type === 'pdf')
          await page.screenshot({ path: `${shots}/${who}-list-${theme}-${width(page)}.png` });
        await open.click();
        await shown(page, name, type);
        if (shots) {
          await page.waitForTimeout(900);
          await page.screenshot({ path: `${shots}/${who}-${type}-${theme}-${width(page)}.png` });
        }
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      const saved = page.waitForEvent('download');
      await page.getByRole('button', { name: t.downloadFor(subject(title(type))) }).click();
      expect((await saved).suggestedFilename()).toBe(name);
    }
    ok();
    out();
  }
  healthy();
  outside();

  const mine = (await (await client.get('/api/me/project-applications')).json()) as {
    id: number;
    projectTitle: string;
  }[];
  const id = mine.find((a) => a.projectTitle === title('pdf'))!.id;
  expect((await admin.get(`/api/application/${id}/download-cv`)).status()).toBe(403);
  await client.dispose();
  await admin.dispose();
});

const width = (page: Page) => page.viewportSize()!.width;

/** No request may leave for a host a document named, and no script of a document may run. */
function watchOutside(page: Page) {
  const bad: string[] = [];
  page.context().on('request', (r) => void (r.url().startsWith(EVIL) && bad.push(r.url())));
  page.on('dialog', (d) => bad.push(`dialog: ${d.message()}`));
  return () => expect(bad).toEqual([]);
}

async function shown(page: Page, name: string, type: (typeof types)[number]) {
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('status').filter({ hasText: t.loading })).toHaveCount(0);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  if (type === 'png') {
    await expect(dialog.getByRole('img', { name: t.document(name) })).toBeVisible();
    await dialog.getByRole('button', { name: t.zoomIn }).click();
    await expect(dialog.getByTestId('cv-zoom-level')).toHaveText(t.zoomLevel(150));
    await dialog.getByRole('button', { name: t.zoomReset }).click();
  } else if (type === 'docx') {
    await expect(dialog.getByText(t.docxNote)).toBeVisible();
    const frame = dialog.frameLocator('iframe');
    await expect(frame.getByText(lines[0])).toBeVisible();
    await expect(frame.locator('script, iframe, a[href], img:not([src^="data:"])')).toHaveCount(0);
    await frame.getByText('Σύνδεσμος script').click();
    expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(page.url().startsWith(base)).toBeTruthy();
    // Escape with the focus inside the frame must still close the window.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.locator(':focus').click();
    await expect(page.getByRole('dialog', { name }).getByText(t.docxNote)).toBeVisible();
  } else if (await page.evaluate(() => navigator.pdfViewerEnabled)) {
    await expect(dialog.locator('iframe')).toBeVisible();
  } else {
    await expect(dialog.getByText(t.noPdfTitle)).toBeVisible();
  }
}

import { beforeEach, describe, expect, it } from 'vitest';
import { DOCX_FRAME, renderDocx } from '../docx';
import { buildDocx, externalLink, externalRel, paragraph, picture } from '../../../e2e/support/docx';

const render = async (parts: Parameters<typeof buildDocx>[0], narrow = false) => {
  const doc = document.implementation.createHTMLDocument('');
  await renderDocx(await buildDocx(parts), doc, { narrow });
  return doc;
};

describe('renderDocx', () => {
  beforeEach(() => {
    window.pwned = undefined;
  });

  it('renders the text of the document into the given document', async () => {
    const doc = await render({ body: paragraph('Μαρία Παπαδοπούλου') });
    expect(doc.body.textContent).toContain('Μαρία Παπαδοπούλου');
    expect(document.body).toHaveTextContent('');
  });

  it('creates every element in the target document, so its CSP governs them', async () => {
    const doc = await render({ body: paragraph('x') });
    for (const element of doc.querySelectorAll('*')) expect(element.ownerDocument).toBe(doc);
  });

  it('drops embedded HTML chunks, which the library would run in an iframe', async () => {
    const doc = await render({
      body: `${paragraph('before')}<w:altChunk r:id="rId9"/>`,
      rels: '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="chunk.html"/>',
      files: { 'word/chunk.html': '<script>parent.pwned = true</script>' },
    });
    expect(doc.body.textContent).toContain('before');
    expect(doc.querySelector('iframe, script, object, embed')).toBeNull();
    expect(doc.documentElement.outerHTML).not.toContain('pwned');
  });

  it.each(['javascript:alert(1)', 'https://tracker.example/click'])('leaves a link to %s inert', async (target) => {
    const doc = await render({
      body: externalLink('rId5', 'πάτα εδώ'),
      rels: externalRel('rId5', 'hyperlink', target),
    });
    const link = doc.querySelector('a')!;
    expect(link.textContent).toBe('πάτα εδώ');
    expect(link.hasAttribute('href')).toBe(false);
  });

  it('never points an image outside the file', async () => {
    const doc = await render({
      body: picture('rId7'),
      rels: externalRel('rId7', 'image', 'https://tracker.example/pixel.png'),
    });
    for (const image of doc.querySelectorAll('img')) expect(image.getAttribute('src') ?? 'data:').toMatch(/^data:/);
  });

  it('reflows the text on a narrow screen instead of keeping the paper width', async () => {
    const wide = await render({ body: paragraph('x') });
    const narrow = await render({ body: paragraph('x') }, true);
    const page = (doc: Document) => doc.querySelector<HTMLElement>('section.docx')!.style.width;
    expect(page(wide)).not.toBe('');
    expect(page(narrow)).toBe('');
  });

  it('rejects bytes that are not a DOCX', async () => {
    const doc = document.implementation.createHTMLDocument('');
    await expect(renderDocx(new TextEncoder().encode('not a zip'), doc, { narrow: false })).rejects.toThrow();
  });

  it('ships a frame that forbids scripts and every remote load', () => {
    expect(DOCX_FRAME).toContain("default-src 'none'");
    expect(DOCX_FRAME).toContain('img-src data:');
    expect(DOCX_FRAME).not.toMatch(/script-src|https?:/);
  });
});

declare global {
  interface Window {
    pwned?: boolean;
  }
}

import type { Options } from 'docx-preview';

/**
 * The page a DOCX is drawn into. It is loaded in an iframe sandboxed without `allow-scripts`, and its policy
 * refuses every remote load: only inline styles and the images and fonts packed inside the file can be used.
 */
export const DOCX_FRAME = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<style>
  html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
  body .docx-wrapper { background: transparent !important; padding: 0 !important; gap: 20px; }
  body .docx-wrapper > section.docx { margin: 0 !important; background: #fff; color: #000; border-radius: 6px; box-shadow: 0 14px 34px -18px #0006; }
  body.narrow .docx-wrapper > section.docx { padding: 24px 20px !important; min-height: 0 !important; }
  body.narrow .docx-wrapper { align-items: stretch; }
  body.narrow img { max-width: 100%; height: auto; }
  a { color: inherit; }
</style>
</head>
<body></body>
</html>`;

const BLOCKED_TAGS = new Set(['script', 'iframe', 'frame', 'object', 'embed', 'link', 'meta', 'base', 'form']);
const BLOCKED_PROPS = /^(on|href$|innerHTML$|outerHTML$|srcdoc$|action$|formAction$)/i;

/**
 * Replaces the element factory of docx-preview. The library's own one creates elements in the app's document,
 * where an image would load under the app's rules; this one creates them inside the sandboxed frame.
 * Links are left without a target and active content is never created.
 */
function elementFactory(doc: Document): Options['h'] {
  const build: Options['h'] = (node) => {
    if (typeof node === 'string') return doc.createTextNode(node);
    if ('nodeType' in node) return node as Node;
    const { ns, tagName, className, style, children, ...props } = node;
    const nested = () => (children ?? []).filter((c) => c != null).map(build);
    if (tagName === '#comment') return doc.createComment('');
    if (BLOCKED_TAGS.has(tagName.toLowerCase())) return doc.createComment('');
    if (tagName === '#fragment') {
      const fragment = doc.createDocumentFragment();
      fragment.append(...nested());
      return fragment;
    }
    const element = (ns ? doc.createElementNS(ns, tagName) : doc.createElement(tagName)) as HTMLElement;
    if (className) element.setAttribute('class', className);
    if (typeof style === 'string') element.setAttribute('style', style);
    else if (style) Object.assign(element.style, style);
    for (const [key, value] of Object.entries(props)) {
      if (value !== undefined && !BLOCKED_PROPS.test(key)) Reflect.set(element, key, value);
    }
    if (tagName === 'style') element.textContent = (children ?? []).join('');
    else element.append(...nested());
    return element;
  };
  return build;
}

/** Draws a DOCX into `doc`. The library is fetched on the first call, so it stays out of the initial bundle. */
export async function renderDocx(
  data: Blob | Uint8Array,
  doc: Document,
  { narrow }: { narrow: boolean },
): Promise<void> {
  const { parseAsync, renderDocument } = await import('docx-preview');
  const options: Partial<Options> = {
    h: elementFactory(doc),
    // Embedded HTML would be placed in an iframe of its own.
    renderAltChunks: false,
    useBase64URL: true,
    ignoreWidth: narrow,
    ignoreHeight: narrow,
  };
  const nodes = await renderDocument(await parseAsync(data, options), options);
  doc.body.classList.toggle('narrow', narrow);
  for (const node of nodes) (node.nodeName === 'STYLE' ? doc.head : doc.body).append(node);
  // A picture that is linked rather than packed has nothing to show.
  for (const image of doc.querySelectorAll('img:not([src^="data:"])')) image.remove();
}

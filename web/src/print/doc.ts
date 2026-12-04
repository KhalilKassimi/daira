/* Print engine (port of v1 printDoc): the same A4 document CSS, fonts
   self-hosted (no Google Fonts request), shown in an in-app preview
   (no popup blocker) with Print and Download-PDF (html2pdf). */
import cairo400ar from '@fontsource/cairo/files/cairo-arabic-400-normal.woff2?url';
import cairo700ar from '@fontsource/cairo/files/cairo-arabic-700-normal.woff2?url';
import cairo400la from '@fontsource/cairo/files/cairo-latin-400-normal.woff2?url';
import cairo700la from '@fontsource/cairo/files/cairo-latin-700-normal.woff2?url';
import amiri400ar from '@fontsource/amiri/files/amiri-arabic-400-normal.woff2?url';
import amiri700ar from '@fontsource/amiri/files/amiri-arabic-700-normal.woff2?url';
import amiri400la from '@fontsource/amiri/files/amiri-latin-400-normal.woff2?url';
import amiri700la from '@fontsource/amiri/files/amiri-latin-700-normal.woff2?url';

/** HTML-escape anything that goes into a template */
export const esc = (s: unknown) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const AR = 'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC';
const face = (fam: string, w: number, url: string, range?: string) =>
  `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(${url}) format('woff2');${range ? 'unicode-range:' + range + ';' : ''}}`;
export const FONT_CSS = [
  face('DCairo', 400, cairo400la), face('DCairo', 700, cairo700la), face('DCairo', 400, cairo400ar, AR), face('DCairo', 700, cairo700ar, AR),
  face('DAmiri', 400, amiri400la), face('DAmiri', 700, amiri700la), face('DAmiri', 400, amiri400ar, AR), face('DAmiri', 700, amiri700ar, AR),
].join('\n');

/** v1 document CSS, scoped under .pdoc so the PDF render never leaks into the app */
export const DOC_CSS = `
.pdoc{font-family:'DCairo',Arial,sans-serif;color:#111;font-size:13px;line-height:1.55;max-width:700px;margin:0 auto;background:#fff}
.pdoc *{box-sizing:border-box}
.pdoc .doc-head{text-align:center;border-bottom:3px solid #14532D;padding-bottom:10px;margin-bottom:14px}
.pdoc .doc-head h1{margin:.2rem 0;font-size:20px;color:#14532D}
.pdoc .doc-head .sub{color:#555;font-size:12px}
.pdoc table{width:100%;border-collapse:collapse;margin:10px 0;font-size:13px}
.pdoc th,.pdoc td{border:1px solid #999;padding:6px 8px;text-align:start;vertical-align:top}
.pdoc th{background:#eef4f0}
.pdoc .row2{display:flex;justify-content:space-between;gap:10px;margin:8px 0}
.pdoc .sig{margin-top:34px;display:flex;justify-content:space-between;gap:16px}
.pdoc .sig div{border-top:1px solid #333;padding-top:4px;width:44%;text-align:center;font-size:12px;color:#555}
.pdoc .qr{text-align:center;margin:12px 0}
.pdoc .qr svg{width:220px;height:220px}
.pdoc .foot{margin-top:16px;font-size:11px;color:#666;text-align:center;border-top:1px solid #ccc;padding-top:8px}
.pdoc h2{font-size:15px;color:#14532D;margin:14px 0 6px}
.pdoc p{margin:6px 0}
.pdoc .muted{color:#555}
.pdoc .ltr-field{direction:ltr;text-align:left;unicode-bidi:isolate}
.pdoc .frame{border:1.5px solid #333;padding:10px 12px;margin:14px 0}
.pdoc .dashed{border:2px dashed #999;padding:12px;margin-top:16px}
`;

/** the page loaded in the preview iframe (and printed from it) */
export function docPage(title: string, body: string, dir: 'ltr' | 'rtl') {
  return `<!DOCTYPE html><html dir="${dir}" lang="${dir === 'rtl' ? 'ar' : 'fr'}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>${FONT_CSS}
html,body{margin:0;background:#fff}
body{padding:18px}
${DOC_CSS}
@media print{
  @page{size:A4 portrait;margin:15mm 12mm}
  body{padding:0}
  .pdoc{font-family:'DAmiri','DCairo',serif}
}
</style></head><body><div class="pdoc">${body}</div></body></html>`;
}

/** render the same document to an A4 PDF file (html2pdf is loaded only when asked) */
export async function downloadPdf(title: string, body: string, dir: 'ltr' | 'rtl') {
  const { default: html2pdf } = await import('html2pdf.js');
  const style = document.createElement('style');
  style.textContent = FONT_CSS + DOC_CSS;
  document.head.appendChild(style);
  const holder = document.createElement('div');
  holder.dir = dir;
  holder.className = 'pdoc';
  // not attached and not positioned off-screen: html2pdf clones the element into
  // its own render container, and an off-screen copy rasterises to an empty canvas.
  holder.style.cssText = 'width:700px;padding:0';
  holder.innerHTML = body;
  try {
    await document.fonts.ready;
    const name = (title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'document') + '.pdf';
    await html2pdf().set({
      margin: 10, filename: name, image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    }).from(holder).save();
  } finally {
    holder.remove();
    style.remove();
  }
}

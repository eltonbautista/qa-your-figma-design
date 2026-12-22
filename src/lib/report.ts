import { CATEGORY_LABEL, flattenFindings } from '@/lib/categories';
import { isConclusive } from '@/lib/check';
import type { QaResult } from '@/lib/types';

const esc = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** One HTML file with the pictures inside it, so it can be sent to someone and opened offline. */
export function buildReport(r: QaResult, images: { figma: string; page: string }): string {
  const rows = flattenFindings(r.findings)
    .map(
      (f) => `<tr><td>${esc(CATEGORY_LABEL[f.category])}</td><td>${esc(f.layerPath)}</td><td>${esc(f.property)}</td>` +
        `<td>${esc(f.design)}</td><td>${esc(f.page)}</td><td>${esc(f.explanation?.explanation ?? '')}</td></tr>`,
    )
    .join('\n');
  const missing = r.coverage?.missing ?? [];
  const verdict = r.origin === 'png'
    ? 'Picture-only comparison: a PNG has no layers to measure.'
    : isConclusive(r.coverage) ? r.summary : 'Not enough of the design was found on this page to judge it.';
  const img = (src: string, label: string) =>
    /^data:image\/(png|svg\+xml);base64,[A-Za-z0-9+/=]*$/.test(src) ? `<figure><figcaption>${label}</figcaption><img src="${src}" alt="${label}"></figure>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>Design check: ${esc(r.name ?? r.slug)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:32px auto;max-width:1200px;padding:0 16px;color:#17181b}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #d8d8d2;padding:8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.pics{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{width:100%;border:1px solid #d8d8d2}figcaption{font-weight:600;margin-bottom:6px}</style></head><body>
<h1>${esc(r.name ?? r.slug)}</h1>
<p>${esc(verdict)}</p>
<p>Page: ${esc(r.pageUrl)}<br>Checked: ${esc(r.createdAt.slice(0, 16).replace('T', ' '))} UTC, at ${r.frame.width}px wide${
    r.coverage && r.coverage.totalText > 0 ? `<br>Text layers found on the page: ${r.coverage.matchedText} of ${r.coverage.totalText}` : ''}</p>
${rows ? `<h2>Differences</h2><table><thead><tr><th>Type</th><th>Layer</th><th>Property</th><th>Design</th><th>Page</th><th>What it means</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
${missing.length ? `<h2>In the design, not found on the page</h2><ul>${missing.map((m) => `<li>“${esc(m.text)}” (${esc(m.path)})</li>`).join('')}</ul>` : ''}
<h2>Pictures</h2><div class="pics">${img(images.figma, 'Design')}${img(images.page, 'Page')}</div>
</body></html>`;
}

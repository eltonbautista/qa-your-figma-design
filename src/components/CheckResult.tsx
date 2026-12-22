'use client';

import { useEffect, useMemo, useState } from 'react';
import { isConclusive } from '@/lib/check';
import { buildReport } from '@/lib/report';
import { blobToDataUrl } from '@/lib/client/images';
import type { ImportedDesign } from '@/lib/client/import';
import type { QaResult } from '@/lib/types';
import { ResultsViewer } from './ResultsViewer';
import styles from './Checker.module.css';

export type Outcome = { result: QaResult; page: Blob; diff: Blob | null } | { error: string };

/** Object URLs for the pictures, released when they change or the result goes away. */
function useImageUrls(figma: Blob, page: Blob, diff: Blob | null) {
  const urls = useMemo(
    () => ({ figma: URL.createObjectURL(figma), page: URL.createObjectURL(page), diff: diff && URL.createObjectURL(diff) }),
    [figma, page, diff],
  );
  useEffect(() => () => {
    // Later than any re-mount that React does in development.
    setTimeout(() => Object.values(urls).forEach((u) => u && URL.revokeObjectURL(u)), 60_000);
  }, [urls]);
  return urls;
}

export function CheckResult({ item, outcome }: { item: ImportedDesign; outcome: Outcome }) {
  if ('error' in outcome) {
    return (
      <div role="alert" className={styles.failed}>
        <h2>{item.design.name} could not be checked</h2>
        <p>{outcome.error}</p>
      </div>
    );
  }
  return <Result item={item} {...outcome} />;
}

function Result({ item, result, page, diff }: { item: ImportedDesign; result: QaResult; page: Blob; diff: Blob | null }) {
  const images = useImageUrls(item.image, page, diff);
  const [saving, setSaving] = useState(false);
  const { coverage } = result;
  const pictureOnly = result.origin === 'png';
  const conclusive = isConclusive(coverage);

  async function download() {
    setSaving(true);
    try {
      const [figma, shot] = await Promise.all([blobToDataUrl(item.image), blobToDataUrl(page)]);
      const url = URL.createObjectURL(new Blob([buildReport(result, { figma, page: shot })], { type: 'text/html' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `design-check-${(result.name ?? 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report'}.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <header className={styles.verdict}>
        <h2>
          {pictureOnly ? 'Compare the pictures' : conclusive ? result.summary.split(':')[0].replace(/\.$/, '') : 'This doesn’t look like the same screen'}
        </h2>
        {pictureOnly && <p>A PNG has no layers, so nothing could be measured. Use the slider and the diff, or upload the frame as SVG to get a list of differences.</p>}
        {!pictureOnly && !conclusive && (
          <p>
            Only {coverage!.matchedText} of {coverage!.totalText} pieces of text in the design were found on the page, so the list below isn’t reliable.
            Check that the link opens the right page, that it doesn’t need a login, and that the picture on the right is what you expected.
          </p>
        )}
        {!pictureOnly && conclusive && coverage && (
          <p>
            {coverage.matchedText} of {coverage.totalText} pieces of text in the design were found on the page and compared at {result.frame.width}px wide.
          </p>
        )}
        <p className={styles.quiet}>
          <a href={result.pageUrl} target="_blank" rel="noreferrer">{result.pageUrl}</a>
          {result.figmaUrl && <> · <a href={result.figmaUrl} target="_blank" rel="noreferrer">Figma frame</a></>}
        </p>
        <button type="button" className={styles.secondary} disabled={saving} onClick={() => void download()}>{saving ? 'Preparing…' : 'Download report'}</button>
      </header>

      {!pictureOnly && coverage && coverage.missing.length > 0 && (
        <details className={styles.missing} open={coverage.missing.length <= 5}>
          <summary>{coverage.missing.length} {coverage.missing.length === 1 ? 'piece' : 'pieces'} of text in the design not found on the page</summary>
          <ul>
            {coverage.missing.map((m) => <li key={m.id}>“{m.text}” <span className={styles.quiet}>{m.path.split(' › ').slice(-3).join(' › ')}</span></li>)}
          </ul>
        </details>
      )}

      <ResultsViewer
        result={result}
        images={images}
        emptyText={pictureOnly ? 'Nothing to measure in a PNG.' : conclusive ? 'No differences found.' : 'Too little matched to say.'}
      />

      <p className={styles.quiet}>
        {result.origin === 'svg' && 'From an SVG, spacing is worked out from positions, and font weight is only compared when the file states it. '}
        {item.approximatePicture && 'The design picture uses the fonts installed on your computer; add a PNG with the same file name for an exact one. '}
        Images, icons, shadows and gradients are not measured. Look for those in the diff.
      </p>
    </>
  );
}

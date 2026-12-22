'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DESIGN_LIMITS } from '@/lib/design/parse';
import type { DesignSource } from '@/lib/types';
import { checkPage, type Stage } from '@/lib/client/api';
import { diffImages, fitPage } from '@/lib/client/images';
import { newKey, pngDesign, type ImportedDesign } from '@/lib/client/import';
import { DesignStep } from './DesignStep';
import { CheckResult, type Outcome } from './CheckResult';
import styles from './Checker.module.css';

const STAGE_TEXT: Record<Stage | 'preparing' | 'pictures', string> = {
  preparing: 'Sending the design',
  waiting: 'Waiting for another check to finish',
  opening: 'Starting a browser',
  loading: 'Opening your page',
  reading: 'Measuring every element',
  comparing: 'Comparing with the design',
  pictures: 'Marking the changed pixels',
};
/** Artwork in the demo frame. It is drawn by hand in Figma, so there is nothing to compare. */
const DEMO_IGNORE = ['Hero Illustration', 'Art/*', 'Banig Divider', 'Sun Mark'];

/** "example.com" is what people type, so fill in the https:// for them. */
export function withScheme(url: string): string {
  const u = url.trim();
  return !u || /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`;
}

export function Checker({ demo = false }: { demo?: boolean }) {
  const [designs, setDesigns] = useState<ImportedDesign[]>([]);
  const [pageUrl, setPageUrl] = useState('');
  const [perFrame, setPerFrame] = useState(false);
  const [ownUrls, setOwnUrls] = useState<Record<string, string>>({});
  const [ignore, setIgnore] = useState('');
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const isDemo = useRef(false);

  const run = useCallback(async (items: ImportedDesign[], urlFor: (d: ImportedDesign) => string, ignoreList: string[]) => {
    setBusy(true);
    setError(null);
    setActive((cur) => (items.some((i) => i.key === cur) ? cur : items[0].key));
    // One at a time: the server runs one real browser per check.
    for (const [i, item] of items.entries()) {
      const label = (s: keyof typeof STAGE_TEXT) =>
        setProgress(`${items.length > 1 ? `${item.design.name} (${i + 1} of ${items.length}): ` : ''}${STAGE_TEXT[s]}…`);
      label('preparing');
      try {
        const { result, screenshot } = await checkPage({ design: item.design, pageUrl: urlFor(item), ignore: ignoreList }, label);
        label('pictures');
        const page = await fitPage(screenshot, result.frame).catch(() => screenshot);
        const diff = await diffImages(item.image, page, result.frame);
        setOutcomes((o) => ({ ...o, [item.key]: { result, page, diff } }));
      } catch (e) {
        setOutcomes((o) => ({ ...o, [item.key]: { error: e instanceof Error ? e.message : 'The check failed. Try again.' } }));
      }
    }
    setProgress('');
    setBusy(false);
  }, []);

  const runDemo = useCallback(async () => {
    isDemo.current = true;
    setBusy(true);
    setProgress('Loading the demo design…');
    try {
      const base = '/examples/mainit-pa-fixture';
      const [design, image] = await Promise.all([
        fetch(`${base}/design.json`).then((r) => r.json() as Promise<DesignSource>),
        fetch(`${base}/figma.png`).then((r) => r.blob()),
      ]);
      const item = { key: newKey(), design, image };
      setDesigns([item]);
      await run([item], () => 'demo', DEMO_IGNORE);
    } catch {
      setBusy(false);
      setProgress('');
      setError('The demo could not be loaded. Check your connection and try again.');
    }
  }, [run]);

  const started = useRef(false);
  useEffect(() => {
    if (!demo || started.current) return;
    started.current = true;
    void runDemo();
  }, [demo, runDemo]);

  const start = () => {
    if (busy) return;
    if (isDemo.current) return void run(designs, () => 'demo', DEMO_IGNORE);
    const urlFor = (d: ImportedDesign) => withScheme((perFrame && designs.length > 1 && ownUrls[d.key]) || pageUrl);
    if (designs.length === 0) return setError('Add a design first (step 1).');
    if (designs.some((d) => !urlFor(d))) return setError('Add the link to your website (step 2).');
    void run(designs, urlFor, ignore.split(',').map((s) => s.trim()).filter(Boolean));
  };

  const add = (more: ImportedDesign[]) => {
    setError(null);
    setDesigns((d) => [...d, ...more]);
  };
  const forget = (key: string) => setOutcomes((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)));
  const remove = (key: string) => {
    setDesigns((d) => d.filter((x) => x.key !== key));
    forget(key);
  };
  const rescale = (key: string, scale: number) => {
    forget(key); // the old result was made at the old size
    setDesigns((list) => list.map((d) => {
      if (d.key !== key || !d.scale) return d;
      const natural = { width: d.design.frame.width * d.scale, height: d.design.frame.height * d.scale };
      return { ...d, scale, design: pngDesign(d.design.name, natural, scale) };
    }));
  };
  const reset = () => {
    isDemo.current = false;
    setDesigns([]);
    setOutcomes({});
    setActive(null);
    setError(null);
    window.history.replaceState(null, '', '/check');
  };

  const finished = designs.filter((d) => outcomes[d.key]);
  const current = finished.find((d) => d.key === active) ?? finished[0];
  const hasResults = finished.length > 0;

  useEffect(() => {
    if (hasResults) resultsRef.current?.scrollIntoView({ block: 'start' });
  }, [hasResults]);

  const status = (
    <div role="status" className={styles.status}>
      {busy && <><span className={styles.spinner} aria-hidden="true" />{progress} <span className={styles.quiet}>Usually under 30 seconds per screen.</span></>}
    </div>
  );

  return (
    <>
      {!demo && (
        <div className={styles.steps}>
          <section className={styles.step} aria-labelledby="step-design">
            <h2 id="step-design"><span className={styles.number}>1</span> Your design</h2>
            {designs.length > 0 && (
              <ul className={styles.designs}>
                {designs.map((d) => (
                  <li key={d.key}>
                    <span className={styles.designName}>{d.design.name}</span>
                    <span className={styles.quiet}>
                      {Math.round(d.design.frame.width)} × {Math.round(d.design.frame.height)} px
                      {d.design.origin === 'png' ? ' · picture only' : ''}
                    </span>
                    {d.scale && (
                      <label className={styles.scale}>
                        Exported at{' '}
                        <select value={d.scale} disabled={busy} onChange={(e) => rescale(d.key, Number(e.target.value))}>
                          {[...new Set([1, 1.5, 2, 3, 4, d.scale])].map((s) => <option key={s} value={s}>{s}x</option>)}
                        </select>
                      </label>
                    )}
                    <button type="button" className={styles.link} disabled={busy} onClick={() => remove(d.key)} aria-label={`Remove ${d.design.name}`}>Remove</button>
                    {(d.design.frame.width < DESIGN_LIMITS.minWidth || d.design.frame.width > DESIGN_LIMITS.maxWidth) && (
                      <span className={styles.warn}>This is not the size of a screen, so it can’t be checked.</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <DesignStep onAdd={add} hasDesigns={designs.length > 0} />
          </section>

          <form className={styles.step} aria-labelledby="step-page" onSubmit={(e) => { e.preventDefault(); start(); }}>
            <h2 id="step-page"><span className={styles.number}>2</span> Your website</h2>
            <label className={styles.field}>
              <span>Link to the page</span>
              <input inputMode="url" autoComplete="url" spellCheck={false} placeholder="https://your-site.com" value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} />
            </label>
            <p className={styles.quiet}>It has to be online and open to anyone. Preview links work. Pages behind a login don’t.</p>
            {designs.length > 1 && (
              <label className={styles.check}>
                <input type="checkbox" checked={perFrame} onChange={(e) => setPerFrame(e.target.checked)} /> These designs are different pages
              </label>
            )}
            {perFrame && designs.length > 1 && designs.map((d) => (
              <label key={d.key} className={styles.field}>
                <span>Link for “{d.design.name}”</span>
                <input inputMode="url" spellCheck={false} placeholder={pageUrl || 'https://your-site.com/about'} value={ownUrls[d.key] ?? ''}
                  onChange={(e) => setOwnUrls((u) => ({ ...u, [d.key]: e.target.value }))} />
              </label>
            ))}
            <details className={styles.details}>
              <summary>Skip some layers</summary>
              <label className={styles.field}>
                <span>Layer names, separated by commas</span>
                <input value={ignore} onChange={(e) => setIgnore(e.target.value)} placeholder="Hero image, Icon/*" />
              </label>
              <p className={styles.quiet}>Useful for artwork and placeholder content. End a name with * to match everything that starts with it.</p>
            </details>
            <button type="submit" className={designs.length > 0 ? styles.primary : styles.secondary} disabled={busy}>{busy ? 'Checking…' : 'Check my page'}</button>
            {!hasResults && status}
            {error && <p role="alert" className={styles.error}>{error}</p>}
          </form>
        </div>
      )}

      {demo && !hasResults && (
        <div className={styles.demoWait}>
          {status}
          {error && <p role="alert" className={styles.error}>{error}</p>}
        </div>
      )}

      {hasResults && current && (
        <section ref={resultsRef} className={styles.results} aria-label="Results">
          <div className={styles.resultBar}>
            {finished.length > 1 && (
              <div className={styles.tabs} role="group" aria-label="Checked designs">
                {finished.map((d) => (
                  <button key={d.key} type="button" aria-pressed={d.key === current.key} onClick={() => setActive(d.key)}>{d.design.name}</button>
                ))}
              </div>
            )}
            <button type="button" className={styles.secondary} disabled={busy} onClick={start}>Check again</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={reset} hidden={demo}>Start over</button>
            {status}
          </div>
          <CheckResult key={current.key} item={current} outcome={outcomes[current.key]} />
        </section>
      )}
    </>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { FrameInfo } from '@/lib/figma/client';
import { importFromFigma } from '@/lib/client/api';
import { importFiles, type ImportedDesign } from '@/lib/client/import';
import { DESIGN_LIMITS } from '@/lib/design/parse';
import styles from './Checker.module.css';

const MAX_PICK = 8;
const isScreen = (f: FrameInfo) => f.width >= DESIGN_LIMITS.minWidth && f.width <= DESIGN_LIMITS.maxWidth && f.height <= DESIGN_LIMITS.maxHeight;

export function DesignStep({ onAdd, hasDesigns }: { onAdd: (d: ImportedDesign[]) => void; hasDesigns: boolean }) {
  const [way, setWay] = useState<'link' | 'upload'>('link');
  return (
    <div>
      <div className={styles.tabs} role="group" aria-label="How to add your design">
        <button type="button" aria-pressed={way === 'link'} onClick={() => setWay('link')}>Figma link</button>
        <button type="button" aria-pressed={way === 'upload'} onClick={() => setWay('upload')}>Upload or paste</button>
      </div>
      {/* Both stay mounted so switching tabs doesn't clear what was typed. */}
      <div hidden={way !== 'link'}><FigmaLink onAdd={onAdd} hasDesigns={hasDesigns} /></div>
      <div hidden={way !== 'upload'}><Upload onAdd={(d) => onAdd(d)} onPasted={() => setWay('upload')} /></div>
    </div>
  );
}

function FigmaLink({ onAdd, hasDesigns }: { onAdd: (d: ImportedDesign[]) => void; hasDesigns: boolean }) {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<{ file: string; frames: FrameInfo[] } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  async function load(nodeIds?: string[]) {
    setBusy(true);
    setError(null);
    try {
      const r = await importFromFigma(url, token, nodeIds);
      if ('frames' in r) {
        setList(r);
        setPicked([]);
        if (r.frames.length === 0) setError('There are no frames in that file.');
      } else {
        if (r.problems.length > 0) setError(r.problems.join(' '));
        if (r.designs.length > 0) {
          onAdd(r.designs);
          setList(null);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The import failed. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return setError('Paste a link to your Figma file or frame.');
    if (!token.trim()) return setError('Paste your Figma access token, or use “Upload or paste”, which doesn’t need one.');
    void load();
  };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_PICK ? [...p, id] : p));

  return (
    <>
      <form onSubmit={submit} className={styles.fields} noValidate>
        <label className={styles.field}>
          <span>Link to a file or frame</span>
          <input inputMode="url" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.figma.com/design/…" />
        </label>
        <label className={styles.field}>
          <span>Figma access token</span>
          <input type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} placeholder="figd_…" />
        </label>
        <p className={styles.quiet}>Used once to read your file. It isn’t stored or logged.</p>
        <details className={styles.details}>
          <summary>How to get a token</summary>
          <ol>
            <li>In Figma, open the menu at the top left, then <b>Help and account</b>, then <b>Account settings</b>.</li>
            <li>Open <b>Security</b> and choose <b>Generate new token</b>.</li>
            <li>Give it only the <b>file_content:read</b> scope and the shortest expiry.</li>
            <li>Copy it here. You can delete it in Figma when you’re done.</li>
          </ol>
          <p>No token? “Upload or paste” works without one.</p>
        </details>
        <button type="submit" className={hasDesigns ? styles.secondary : styles.primary} disabled={busy}>
          {busy && !list ? 'Importing…' : hasDesigns ? 'Import another' : 'Import design'}
        </button>
      </form>

      {list && list.frames.length > 0 && (
        <fieldset className={styles.frames} disabled={busy}>
          <legend>Pick the screens to check in “{list.file}”</legend>
          <ul>
            {list.frames.map((f, i) => (
              <li key={f.id}>
                {f.page !== list.frames[i - 1]?.page && <p className={styles.pageName}>{f.page}</p>}
                <label className={styles.check}>
                  <input type="checkbox" checked={picked.includes(f.id)} disabled={!isScreen(f) || (!picked.includes(f.id) && picked.length >= MAX_PICK)} onChange={() => toggle(f.id)} />
                  {f.name} <span className={styles.quiet}>{f.width} × {f.height}{isScreen(f) ? '' : ' · not a screen size'}</span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" className={styles.primary} disabled={picked.length === 0} onClick={() => void load(picked)}>
            {busy ? 'Importing…' : picked.length === 0 ? 'Import screens' : `Import ${picked.length} ${picked.length === 1 ? 'screen' : 'screens'}`}
          </button>
          <p className={styles.quiet}>Up to {MAX_PICK} at a time. All of them count as one import against your Figma allowance.</p>
        </fieldset>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </>
  );
}

function Upload({ onAdd, onPasted }: { onAdd: (d: ImportedDesign[]) => void; onPasted: () => void }) {
  const [problems, setProblems] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const take = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    const r = await importFiles(files);
    setProblems(r.problems);
    if (r.designs.length > 0) onAdd(r.designs);
    setBusy(false);
  }, [onAdd]);

  // Paste anywhere on the page: SVG code ("Copy as SVG"), a picture ("Copy as PNG") or files.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;
      const text = e.clipboardData.getData('text/plain');
      const files = Array.from(e.clipboardData.files);
      if (/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) files.splice(0, files.length, new File([text], 'Pasted frame.svg', { type: 'image/svg+xml' }));
      if (files.length === 0) {
        // Plain Ctrl/Cmd+C in Figma puts its private format on the clipboard.
        if (/\(figma\)|figmeta/.test(e.clipboardData.getData('text/html'))) {
          e.preventDefault();
          onPasted();
          setProblems(['That copy can only be pasted back into Figma. Right-click the frame, choose “Copy/Paste as”, then “Copy as SVG”, and paste again.']);
        }
        return;
      }
      e.preventDefault();
      onPasted();
      void take(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [take, onPasted]);

  return (
    <>
      <div
        className={styles.drop}
        data-over={over || undefined}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(Array.from(e.dataTransfer.files)); }}
      >
        <p><b>Drop SVG files here</b>, or paste a frame copied as SVG</p>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading…' : 'Choose files'}</button>
        <input ref={input} type="file" multiple hidden accept=".svg,.png,.fig,image/svg+xml,image/png" aria-label="Design files"
          onChange={(e) => { void take(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        <p className={styles.quiet}>No token needed. Files stay in your browser; only the measurements are sent.</p>
      </div>
      {problems.length > 0 && <div role="alert" className={styles.error}>{problems.map((p) => <p key={p}>{p}</p>)}</div>}
      <details className={styles.details} open>
        <summary>How to export from Figma</summary>
        <ol>
          <li>Select one or more whole screens. For the whole file, select every frame.</li>
          <li>In the <b>Export</b> panel choose <b>SVG</b>, open the <b>…</b> menu and untick <b>Outline text</b>. Tick <b>Include “id” attribute</b> to keep layer names.</li>
          <li>Export, then drop the files here.</li>
        </ol>
        <p>Optional: export the same frames as PNG too, for a picture with the exact fonts. A PNG on its own can only be compared by eye.</p>
      </details>
    </>
  );
}

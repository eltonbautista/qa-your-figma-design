'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import styles from './RunForm.module.css';

export default function RunForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const payload = Object.fromEntries(data.entries());
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Run failed');
      router.push(`/results/${json.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Run failed');
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      <label className={styles.field}>
        <span>Figma frame URL</span>
        <input name="figmaUrl" type="url" required placeholder="https://www.figma.com/design/…?node-id=1-2" />
      </label>
      <label className={styles.field}>
        <span>Page URL</span>
        <input name="pageUrl" type="url" required placeholder="http://localhost:3000/demo/mainit-pa" />
      </label>
      <label className={styles.field}>
        <span>Slug</span>
        <input name="slug" required pattern="[a-z0-9\-]{1,40}" maxLength={40} placeholder="my-page" />
      </label>
      <label className={styles.field}>
        <span>Ignore layers (optional, comma-separated)</span>
        <input name="ignore" placeholder="Logo, Hero image" />
      </label>
      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? 'Running…' : 'Run comparison'}
      </button>
      <p className={styles.error} role="alert" hidden={!error}>{error}</p>
    </form>
  );
}

import Link from 'next/link';
import RunForm from '@/components/RunForm';
import styles from './page.module.css';

export default function RunPage() {
  const allowed = process.env.QA_ALLOW_RUNS === 'true';
  return (
    <main className={styles.main}>
      <p className={styles.eyebrow}>Figma-to-code QA</p>
      <h1 className={styles.title}>Run a comparison</h1>
      {allowed ? (
        <>
          <p className={styles.lead}>
            Runs locally only. Needs <code>FIGMA_TOKEN</code> in <code>.env.local</code>. Results written at runtime
            show up straight away in <code>next dev</code>; a production build needs a rebuild first.
          </p>
          <RunForm />
        </>
      ) : (
        <p className={styles.notice} role="status">Runs are disabled on this deployment.</p>
      )}
      <p className={styles.back}><Link href="/">Back to saved comparisons</Link></p>
    </main>
  );
}

import Link from 'next/link';
import { listExamples } from '@/lib/examples';
import { CATEGORY_LABEL, categoryVar, countByCategory } from '@/lib/categories';
import styles from './page.module.css';
import type { CSSProperties } from 'react';

export default function Home() {
  const examples = listExamples();

  return (
    <main className={styles.main}>
      <header className={styles.intro}>
        <p className={styles.eyebrow}>Figma-to-code QA</p>
        <h1 className={styles.title}>Where the built page drifts from the design</h1>
        <p className={styles.lead}>
          The tool reads a Figma frame and a live page, pairs each design layer with the element that renders it, and
          lists every difference in colour, type, spacing, size, position, radius and text. Each finding is outlined on
          the two screenshots so you can see it, not just read it.
        </p>
        <div className={styles.actions}>
          <Link href="/check" className={styles.primary}>Check your page</Link>
          <Link href="/check?demo" prefetch={false} className={styles.secondary}>Watch it find 7 planted mistakes</Link>
        </div>
        <p className={styles.small}>Free, no account. Your design and results aren’t stored.</p>
      </header>

      <section className={styles.how} aria-labelledby="how-heading">
        <h2 id="how-heading" className={styles.sectionHeading}>How it works</h2>
        <ol>
          <li><b>Add your design.</b> Paste a link to a Figma file or frame, or drop in frames exported as SVG.</li>
          <li><b>Paste your website’s link.</b> A real browser opens it at the same width as the design.</li>
          <li><b>See what differs.</b> Fix it, check again, and download the report to share.</li>
        </ol>
      </section>

      <section aria-labelledby="examples-heading">
        <h2 id="examples-heading" className={styles.sectionHeading}>Saved example</h2>
        {examples.length === 0 && <p>No saved comparisons yet. Run <code>npm run qa</code> to make one.</p>}
        <ul className={styles.list}>
          {examples.map((r) => (
            <li key={r.slug}>
              <Link href={`/results/${r.slug}`} className={styles.card}>
                <span className={styles.cardTop}>
                  <span className={styles.slug}>{r.name ?? r.slug}</span>
                  <span className={styles.count}>{r.findings.length} findings</span>
                </span>
                <span className={styles.cardSummary}>{r.summary}</span>
                <span className={styles.keys}>
                  {countByCategory(r.findings).map(({ category, count }) => (
                    <span key={category} className={styles.key} style={{ '--cat': categoryVar(category) } as CSSProperties}>
                      <span className={styles.dot} aria-hidden="true" />
                      {CATEGORY_LABEL[category]} {count}
                    </span>
                  ))}
                </span>
                <span className={styles.cardMeta}>
                  Saved <time dateTime={r.createdAt}>{r.createdAt.slice(0, 10)}</time>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className={styles.footnote}>
        The page under test is <Link href="/demo/mainit-pa">a demo bakery landing page</Link> with seven planted defects. The code is <a href="https://github.com/eltonbautista/qa-your-figma-design">on GitHub</a>.
      </p>
    </main>
  );
}

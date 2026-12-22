import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exampleImage, getExample, listExamples } from '@/lib/examples';
import { ResultsViewer } from '@/components/ResultsViewer';
import styles from './page.module.css';

// Only saved examples exist; anything else is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return listExamples().map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: PageProps<'/results/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const result = getExample(slug);
  if (!result) return { title: 'Not found · Figma-to-code QA' };
  return { title: `${result.name ?? result.slug} · Figma-to-code QA`, description: result.summary };
}

export default async function ResultsPage({ params }: PageProps<'/results/[slug]'>) {
  const { slug } = await params;
  const result = getExample(slug);
  if (!result) notFound();

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <Link href="/" className={styles.back}>← Home</Link>
        <h1 className={styles.title}>{result.name ?? result.slug}</h1>
        <p className={styles.summary}>{result.summary}</p>
        <dl className={styles.meta}>
          <div>
            <dt>Design</dt>
            <dd><a href={result.figmaUrl} target="_blank" rel="noreferrer">Figma frame ↗</a></dd>
          </div>
          <div>
            <dt>Page</dt>
            <dd><code>{result.pageUrl}</code></dd>
          </div>
          <div>
            <dt>Run</dt>
            <dd><time dateTime={result.createdAt}>{result.createdAt.slice(0, 10)}</time></dd>
          </div>
          <div>
            <dt>Unpaired layers</dt>
            <dd>{result.unpaired.design} design · {result.unpaired.page} page</dd>
          </div>
          <div>
            <dt>Explanations</dt>
            <dd>{result.explainedBy === 'claude' ? 'Written by Claude' : 'Templates (no AI)'}</dd>
          </div>
        </dl>
      </header>
      <ResultsViewer
        result={result}
        images={{ figma: exampleImage(slug, 'figma'), page: exampleImage(slug, 'page'), diff: exampleImage(slug, 'diff') }}
      />
    </main>
  );
}

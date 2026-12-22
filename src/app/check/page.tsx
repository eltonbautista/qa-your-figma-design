import type { Metadata } from 'next';
import Link from 'next/link';
import { Checker } from '@/components/Checker';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Check a page · Figma-to-code QA',
  description: 'Compare a Figma design with the live page built from it.',
};

export default async function CheckPage({ searchParams }: PageProps<'/check'>) {
  const demo = 'demo' in (await searchParams);
  return (
    <main className={styles.main}>
      <Link href="/" className={styles.back}>← Home</Link>
      <h1 className={styles.title}>{demo ? 'A real check, running now' : 'Check your page against its design'}</h1>
      {demo ? (
        <p className={styles.lead}>
          The server is opening <Link href="/demo/mainit-pa">this bakery page</Link> in a real browser and comparing it with a Figma file that has
          seven mistakes planted in it. <Link href="/check" prefetch={false}>Check your own page</Link>
        </p>
      ) : (
        <p className={styles.lead}>Add a design from Figma and the link to the page built from it. You get a list of what differs, outlined on both.</p>
      )}
      <Checker key={demo ? 'demo' : 'own'} demo={demo} />
    </main>
  );
}

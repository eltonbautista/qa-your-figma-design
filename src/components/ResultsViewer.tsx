'use client';

import { useMemo, useState } from 'react';
import type { QaResult } from '@/lib/types';
import { flattenFindings } from '@/lib/categories';
import { CompareView, type ViewerImages } from './CompareView';
import { FindingsList } from './FindingsList';
import styles from './ResultsViewer.module.css';

/** Owns the selection shared by the image stage and the findings list. */
export function ResultsViewer({ result, images, emptyText }: { result: QaResult; images: ViewerImages; emptyText?: string }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const all = useMemo(() => flattenFindings(result.findings), [result.findings]);
  const selected = all.find((f) => f.id === selectedId) ?? null;

  return (
    <div className={styles.layout}>
      <CompareView result={result} images={images} findings={all} selected={selected} />
      <FindingsList
        findings={result.findings}
        emptyText={emptyText}
        selectedId={selectedId}
        onSelect={(id) => setSelectedId((cur) => (cur === id ? null : id))}
      />
    </div>
  );
}

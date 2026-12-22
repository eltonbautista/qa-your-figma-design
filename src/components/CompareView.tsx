'use client';

import Image from 'next/image';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { Box, Finding, QaResult } from '@/lib/types';
import { CATEGORY_LABEL, categoryVar } from '@/lib/categories';
import styles from './CompareView.module.css';

type Mode = 'slider' | 'overlay' | 'diff';
const MODES: { id: Mode; label: string }[] = [
  { id: 'slider', label: 'Slider' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'diff', label: 'Diff' },
];

/** Addresses of the three pictures. `diff` is null when it could not be made. */
export interface ViewerImages { figma: string; page: string; diff: string | null }

interface Props {
  result: QaResult;
  images: ViewerImages;
  /** Every finding, including related ones, for the faint marks. */
  findings: Finding[];
  selected: Finding | null;
}

/** Positions a box as percentages of the frame, so it scales with the images (containerWidth / frame.width). */
function boxStyle(b: Box, frame: QaResult['frame']): CSSProperties {
  return {
    left: `${(b.x / frame.width) * 100}%`,
    top: `${(b.y / frame.height) * 100}%`,
    width: `${(b.w / frame.width) * 100}%`,
    height: `${(b.h / frame.height) * 100}%`,
  };
}

function boxesDiffer(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1 || Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1;
}

export function CompareView({ result, images, findings, selected }: Props) {
  const [mode, setMode] = useState<Mode>('slider');
  const [reveal, setReveal] = useState(50);
  const [opacity, setOpacity] = useState(50);
  const highlightRef = useRef<HTMLDivElement>(null);
  const rangeId = useId();
  const { frame } = result;

  useEffect(() => {
    if (!selected || !highlightRef.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    highlightRef.current.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
  }, [selected]);

  const topStyle: CSSProperties =
    mode === 'slider' ? { clipPath: `inset(0 ${100 - reveal}% 0 0)` } : { clipPath: 'none', opacity: opacity / 100 };
  const imgProps = { width: frame.width, height: frame.height, unoptimized: true, className: styles.img } as const;

  return (
    <section className={styles.view} aria-label="Design and page comparison">
      <div className={styles.toolbar}>
        <div className={styles.modes} role="group" aria-label="View mode">
          {MODES.filter((m) => m.id !== 'diff' || images.diff).map((m) => (
            <button
              key={m.id}
              type="button"
              className={styles.mode}
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'slider' && (
          <div className={styles.range}>
            <label htmlFor={rangeId}>Reveal design</label>
            <input
              id={rangeId}
              type="range"
              min={0}
              max={100}
              value={reveal}
              onChange={(e) => setReveal(Number(e.target.value))}
            />
            <output htmlFor={rangeId} className={styles.value}>{reveal}%</output>
          </div>
        )}
        {mode === 'overlay' && (
          <div className={styles.range}>
            <label htmlFor={rangeId}>Design opacity</label>
            <input
              id={rangeId}
              type="range"
              min={5}
              max={95}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
            />
            <output htmlFor={rangeId} className={styles.value}>{opacity}%</output>
          </div>
        )}
        {mode === 'diff' && (
          <p className={styles.hint}>Changed pixels are marked in red.</p>
        )}
      </div>

      <div
        className={styles.stage}
        data-testid="stage"
        style={{ aspectRatio: `${frame.width} / ${frame.height}` }}
      >
        {mode === 'diff' && images.diff ? (
          <Image {...imgProps} src={images.diff} alt="Pixel difference between the design and the page" />
        ) : (
          <>
            <Image {...imgProps} src={images.page} alt="Screenshot of the built page" />
            <div className={styles.top} data-testid="top-image" style={topStyle}>
              <Image {...imgProps} src={images.figma} alt="Figma design frame" />
            </div>
            {mode === 'slider' && (
              <>
                <div className={styles.divider} style={{ left: `${reveal}%` }} aria-hidden="true" />
                <span className={`${styles.tag} ${styles.tagLeft}`} aria-hidden="true">Design</span>
                <span className={`${styles.tag} ${styles.tagRight}`} aria-hidden="true">Page</span>
              </>
            )}
          </>
        )}

        <div className={styles.marks} aria-hidden="true">
          {findings.map((f) =>
            f.id === selected?.id ? null : (
              <div
                key={f.id}
                className={styles.mark}
                style={{ ...boxStyle(f.designBox, frame), '--mark': categoryVar(f.category) } as CSSProperties}
              />
            ),
          )}
          {selected && boxesDiffer(selected.designBox, selected.pageBox) && (
            <div
              className={styles.pageBox}
              style={{ ...boxStyle(selected.pageBox, frame), '--mark': categoryVar(selected.category) } as CSSProperties}
            />
          )}
          {selected && (
            <div
              ref={highlightRef}
              key={selected.id}
              data-testid="highlight"
              className={styles.highlight}
              style={{ ...boxStyle(selected.designBox, frame), '--mark': categoryVar(selected.category) } as CSSProperties}
            >
              <span className={styles.highlightTag}>
                {CATEGORY_LABEL[selected.category]} · {selected.property}
              </span>
            </div>
          )}
        </div>
      </div>
      {selected && boxesDiffer(selected.designBox, selected.pageBox) && (
        <p className={styles.legend}>
          <span className={styles.legendSolid} /> design position <span className={styles.legendDashed} /> page position
        </p>
      )}
    </section>
  );
}

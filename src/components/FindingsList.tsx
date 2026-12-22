'use client';

import { useState, type CSSProperties } from 'react';
import type { Finding } from '@/lib/types';
import { CATEGORY_LABEL, categoryVar, groupFindings, groupRepeats } from '@/lib/categories';
import styles from './FindingsList.module.css';

interface Props {
  findings: Finding[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  emptyText?: string;
}

const HEX_RE = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

/** Last two segments of a layer path: enough to recognise the layer without the frame name. */
function shortPath(layerPath: string): string {
  const parts = layerPath.split(' › ');
  return parts.slice(-2).join(' › ');
}

function Value({ value }: { value: string | number }) {
  const text = String(value);
  return (
    <span className={styles.valueText}>
      {HEX_RE.test(text) && <span className={styles.swatch} style={{ background: text }} aria-hidden="true" />}
      {text}
    </span>
  );
}

function FindingItem({ finding, same = [], selectedId, onSelect, depth }: {
  finding: Finding; same?: Finding[]; selectedId: string | null; onSelect: (id: string) => void; depth: number;
}) {
  const [open, setOpen] = useState(false);
  const [sameOpen, setSameOpen] = useState(false);
  const selected = finding.id === selectedId;
  const relatedId = `related-${finding.id}`;
  const title = finding.explanation?.title ?? `${finding.property} differs`;

  return (
    <li
      className={styles.item}
      data-finding-id={finding.id}
      data-selected={selected || undefined}
      style={{ '--cat': categoryVar(finding.category) } as CSSProperties}
    >
      <button type="button" className={styles.select} aria-pressed={selected} onClick={() => onSelect(finding.id)}>
        <span className={styles.titleRow}>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.title}>{title}</span>
          <span className={styles.property}>{finding.property}</span>
        </span>
        <span className={styles.layer} title={finding.layerPath}>{shortPath(finding.layerPath)}</span>
        <span className={styles.values}>
          <span className={styles.valueLabel}>Design</span>
          <Value value={finding.design} />
          <span className={styles.arrow} aria-hidden="true">→</span>
          <span className={styles.valueLabel}>Page</span>
          <Value value={finding.page} />
        </span>
      </button>

      {selected && (
        <div className={styles.details}>
          {finding.explanation && (
            <>
              <p>{finding.explanation.explanation}</p>
              <p><span className={styles.detailLabel}>Likely cause</span> {finding.explanation.likelyCause}</p>
            </>
          )}
          {finding.token && <p><span className={styles.detailLabel}>Token</span> <code>{finding.token}</code></p>}
          {finding.note && <p><span className={styles.detailLabel}>Note</span> {finding.note}</p>}
          <p className={styles.path}><span className={styles.detailLabel}>Layer</span> {finding.layerPath}</p>
        </div>
      )}

      {same.length > 0 && (
        <>
          <button type="button" className={styles.toggle} aria-expanded={sameOpen} onClick={() => setSameOpen((o) => !o)}>
            <span className={styles.chevron} aria-hidden="true">{sameOpen ? '▾' : '▸'}</span>
            Same difference on {same.length} more {same.length === 1 ? 'layer' : 'layers'}
          </button>
          {sameOpen && (
            <ul className={styles.related} data-depth={depth + 1}>
              {same.map((s) => (
                <FindingItem key={s.id} finding={s} selectedId={selectedId} onSelect={onSelect} depth={depth + 1} />
              ))}
            </ul>
          )}
        </>
      )}

      {finding.related.length > 0 && (
        <>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-controls={relatedId}
            onClick={() => setOpen((o) => !o)}
          >
            <span className={styles.chevron} aria-hidden="true">{open ? '▾' : '▸'}</span>
            {finding.related.length} related {finding.related.length === 1 ? 'finding' : 'findings'}
            <span className={styles.toggleHint}>likely caused by this one</span>
          </button>
          {open && (
            <ul id={relatedId} className={styles.related} data-depth={depth + 1}>
              {finding.related.map((r) => (
                <FindingItem key={r.id} finding={r} selectedId={selectedId} onSelect={onSelect} depth={depth + 1} />
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

export function FindingsList({ findings, selectedId, onSelect, emptyText = 'No differences found.' }: Props) {
  const groups = groupFindings(findings);
  return (
    <section className={styles.panel} aria-labelledby="findings-heading">
      <div className={styles.head}>
        <h2 id="findings-heading">Findings</h2>
        <span className={styles.count}>{findings.length}</span>
      </div>
      {findings.length > 0 && <p className={styles.help}>Select a finding to outline it on the images.</p>}
      {groups.length === 0 && <p className={styles.empty}>{emptyText}</p>}
      {groups.map((g) => (
        <div key={g.category} className={styles.group} style={{ '--cat': categoryVar(g.category) } as CSSProperties}>
          <h3 className={styles.groupHeading}>
            <span className={styles.dot} aria-hidden="true" />
            {CATEGORY_LABEL[g.category]}
            <span className={styles.groupCount}>{g.findings.length}</span>
          </h3>
          <ul className={styles.list}>
            {groupRepeats(g.findings).map(({ lead, same }) => (
              <FindingItem key={lead.id} finding={lead} same={same} selectedId={selectedId} onSelect={onSelect} depth={0} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

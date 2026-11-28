import fs from 'node:fs';
import path from 'node:path';
import type { Category, Finding } from '@/lib/types';

export const FIXTURE_DIR = path.join(process.cwd(), 'fixtures/mainit-pa');

export const expected = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'expected.json'), 'utf8')) as {
  figma: { fileKey: string };
  bugs: { id: number; nodeId: string }[];
  unlisted: { nodeId: string }[];
};

export const CATEGORY: Record<number, Category> = {
  1: 'color', 2: 'spacing', 3: 'typography', 4: 'radius', 5: 'position', 6: 'color', 7: 'text',
};

export const bugNode = (n: number) => expected.bugs.find((b) => b.id === n)!.nodeId;

export const findingsOnBug = (top: Finding[], n: number): Finding[] =>
  top.filter((f) => f.figmaNodeId === bugNode(n) && f.category === CATEGORY[n]);

export const missingBugs = (top: Finding[]): number[] =>
  expected.bugs.filter((b) => findingsOnBug(top, b.id).length === 0).map((b) => b.id);

export const falsePositives = (top: Finding[]): string[] => {
  const allowed = new Set([...expected.bugs.map((b) => b.nodeId), ...expected.unlisted.map((u) => u.nodeId)]);
  return top.filter((f) => !allowed.has(f.figmaNodeId)).map((f) => `${f.id} ${f.design} → ${f.page}`);
};

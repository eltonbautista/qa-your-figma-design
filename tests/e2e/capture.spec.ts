import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { capturePage } from '@/lib/page/capture';

test('capture mainit-pa', async () => {
  const { screenshot, elements } = await capturePage('http://localhost:3100/demo/mainit-pa', { width: 1440, height: 2570 });

  // fonts ready
  const h = elements.find((e) => e.text === 'Fresh out of the pugon.');
  expect(h).toBeDefined();
  expect(h!.font.family).toBe('Fraunces');
  expect(h!.font.size).toBe(44);

  // direct text only
  const d = elements.find((e) => e.text === 'Delivery areas')!;
  expect(d).toBeDefined();
  expect(d.childIds.map((id) => elements.find((e) => e.id === id)!.text)).not.toContain('Delivery areas');

  // colors parsed
  const legal = elements.find((e) => e.text?.startsWith('© 2026 Mainit Pa! Bakehouse'));
  expect(legal).toBeDefined();
  expect(legal!.color).toEqual({ r: 107, g: 90, b: 75, a: 1 });

  // screenshot size
  expect(screenshot.readUInt32BE(16)).toBe(1440);

  // invisible skipped
  expect(elements.filter((e) => e.box.w === 0 || e.box.h === 0)).toHaveLength(0);

  const out = path.join(process.cwd(), 'fixtures/mainit-pa/page-elements.json');
  fs.writeFileSync(out, JSON.stringify(elements, null, 2) + '\n');
});

import { test, expect } from '@playwright/test';
import { buildEvaluateSource } from '@/lib/page/capture';
import type { PageElement } from '@/lib/types';

/** Reference OKLCH → sRGB conversion (Björn Ottosson's matrices), to check the in-page result. */
function oklchToSrgb(l: number, c: number, hDeg: number): [number, number, number] {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const gamma = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return lin.map((x) => Math.round(Math.min(1, Math.max(0, gamma(x))) * 255)) as [number, number, number];
}

test('collector normalises non-rgb computed colours to sRGB', async ({ page }) => {
  await page.setContent(`
    <div id="a" style="color: oklch(0.5 0.2 300); background: color(srgb 1 0 0); width: 50px; height: 20px">A</div>
    <div id="b" style="color: lab(50 40 -20); background: rgb(10 20 30 / 0.5); border: 1px solid oklch(0.7 0.1 150); width: 50px; height: 20px">B</div>
    <div id="c" style="color: rgb(107, 90, 75); width: 50px; height: 20px">C</div>
  `);
  const elements = (await page.evaluate(buildEvaluateSource())) as PageElement[];
  const byText = (t: string) => elements.find((e) => e.text === t)!;
  const near = (got: { r: number; g: number; b: number }, want: [number, number, number], tol = 2) => {
    for (const [i, k] of (['r', 'g', 'b'] as const).entries()) {
      expect(Math.abs(got[k] - want[i]), `${k}: got ${JSON.stringify(got)} want ${want}`).toBeLessThanOrEqual(tol);
    }
  };

  const a = byText('A');
  near(a.color, oklchToSrgb(0.5, 0.2, 300));
  expect(a.color.a).toBe(1);
  expect(a.background).toEqual({ r: 255, g: 0, b: 0, a: 1 });

  const b = byText('B');
  expect(b.color.a).toBe(1);
  expect(b.color.r).toBeGreaterThan(b.color.g); // lab(50 40 -20) is a muted magenta
  expect(b.color.b).toBeGreaterThan(b.color.g);
  expect(b.background).toEqual({ r: 10, g: 20, b: 30, a: 0.5 }); // rgb fast path keeps exact values
  expect(b.border).toBeDefined();
  near(b.border!, oklchToSrgb(0.7, 0.1, 150));

  expect(byText('C').color).toEqual({ r: 107, g: 90, b: 75, a: 1 });
});

import { describe, expect, it } from 'vitest';
import { layerName, parseColor } from '@/lib/design/svg';
import { designFromSvgFile, designFromSvgText } from '../helpers/svg';

describe('Figma SVG export', () => {
  const d = designFromSvgFile('fixtures/mainit-pa/figma-frame.svg');
  const byName = (n: string) => d.elements.find((e) => e.name === n)!;

  it('reads the frame', () => {
    expect(d).toMatchObject({ name: 'Desktop / 1440', origin: 'svg', frame: { width: 1440, height: 2570 } });
    expect(d.elements[0].fill).toEqual({ r: 251, g: 244, b: 230, a: 1 });
  });

  it('reads text with its font, colour, lines and position', () => {
    const h = byName('Headline');
    expect(h.text).toBe('Pandesal, still warm when it reaches your door.');
    expect(h.font).toMatchObject({ family: 'Fraunces', size: 72, lineHeight: 76, letterSpacing: -1.44 });
    expect(h.font!.weight).toBeUndefined(); // Figma leaves out the weight of variable fonts
    expect(h.ink).toEqual({ x: 80, baseline: 278.028 });
    expect(h.path).toBe('Desktop / 1440 › Hero › Hero Copy › Headline');
  });

  it('undoes the half-stroke inset of outlined buttons', () => {
    expect(byName('Button/Ghost')).toMatchObject({ box: { x: 296, y: 582, w: 198, h: 56 }, radius: 28 });
  });

  it('nests a label in the button around it', () => {
    const button = byName('Button/Primary');
    const label = d.elements.find((e) => e.text === 'Start my suki plan')!;
    expect(label.parentId).toBe(button.id);
  });

  it('lists parents before children', () => {
    const seen = new Set<string>();
    for (const e of d.elements) {
      if (e.parentId) expect(seen.has(e.parentId)).toBe(true);
      seen.add(e.id);
    }
  });
});

it('explains an export with outlined text', () => {
  expect(() => designFromSvgText('<svg width="10" height="10"><path d="M0 0"/></svg>')).toThrow(/untick “Outline text”/);
});
it('refuses a file that is not an SVG', () => {
  expect(() => designFromSvgText('<html></html>')).toThrow(/not an SVG/);
});
it('reads colours and names the way Figma writes them', () => {
  expect(parseColor('white')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
  expect(parseColor('#abc', 0.5)).toEqual({ r: 170, g: 187, b: 204, a: 0.5 });
  expect(parseColor('url(#paint0)')).toBeUndefined();
  expect(layerName('A \u00c2\u00b7 B_2')).toBe('A · B');
});

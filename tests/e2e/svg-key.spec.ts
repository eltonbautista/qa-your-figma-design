import { BASE_URL } from '../helpers/base-url';
import { test, expect } from '@playwright/test';
import { applyIgnore, checkDesign } from '@/lib/check';
import { MAINIT_IGNORE } from '@/lib/figma/normalize';
import { capturePage, viewportFor } from '@/lib/page/capture';
import { designFromSvgFile } from '../helpers/svg';

/** The same frame and the same planted bugs as the answer key, imported from a Figma SVG export instead of the API. */
test('SVG export: planted bugs it can see are found', async () => {
  const design = designFromSvgFile('fixtures/mainit-pa/figma-frame.svg');
  const { elements } = await capturePage(`${BASE_URL}/demo/mainit-pa`, viewportFor(design.frame));
  const { findings, coverage } = checkDesign({ ...design, elements: applyIgnore(design.elements, MAINIT_IGNORE) }, elements);
  const got = findings.map((f) => `${f.layerPath.split(' › ').at(-1)}|${f.property}|${f.design}|${f.page}`);
  const planted: [string, string][] = [
    ['2 card gap', 'ProductCard|gapBefore|23|24'],
    ['1 button colour', 'Button/Primary|fill|#5B2A87|#5A2A86'],
    ['3 title size', 'Title|fontSize|21|22'],
    ['4 card radius', 'ProductCard|cornerRadius|12|20'],
    ['5 badge position', 'Frame 12|offset|34,35|32,32'],
    ['6 legal colour', 'Legal|color|#D2B48C|#6B5A4B'],
    ['7 cut-off link', 'Delivery areas|text|Delivery|Delivery areas'],
  ];
  expect(planted.filter(([, f]) => !got.includes(f)).map(([n]) => n), `missing, got:\n${got.join('\n')}`).toEqual([]);
  expect(coverage).toMatchObject({ matchedText: 44, totalText: 44 });
  // Everything else must be a side effect of bugs 5 and 7: resized steps and shifted nav links.
  const rest = got.filter((g) => !planted.some(([, f]) => f === g) && !/^(Menu|How it works|Suki plans|Step \d|Frame 47)\|(offset|width)/.test(g));
  expect(rest.filter((g) => g !== 'Title|fontWeight|700|600')).toEqual([]);
});

/**
 * A second design, where the mistakes are in the page. The importer was not built against this one.
 * Font weight (bug 3) can't be found: Figma leaves the weight of variable fonts out of an SVG.
 */
test('SVG export: pricing card, every page bug an SVG can show', async () => {
  const design = designFromSvgFile('fixtures/pricing-card/figma-frame.svg');
  const { elements } = await capturePage(`${BASE_URL}/demo/pricing-card`, viewportFor(design.frame));
  const { findings, coverage } = checkDesign(design, elements);
  const got = findings.map((f) => `${f.layerPath.split(' › ').at(-1)}|${f.property}|${f.design}|${f.page}`);
  expect(coverage).toMatchObject({ matchedText: 8, totalText: 8 });
  expect(got).toEqual([
    'Card|height|404|384', // the wrong gap, added up
    'Plan name|offset|32,85.95|32,82', // the wrong gap, where it starts
    'Button/Subscribe|fill|#5A2A86|#6B3A99',
    'Button/Subscribe|cornerRadius|12|8',
  ]);
});

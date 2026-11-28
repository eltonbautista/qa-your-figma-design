import { describe, it, expect } from 'vitest';
import { parseFigmaUrl } from '@/lib/figma/url';

describe('parseFigmaUrl', () => {
  it('parses node-id with dash', () => {
    expect(
      parseFigmaUrl('https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=1-198&t=x'),
    ).toEqual({ fileKey: 'EwUt6aOlPH32JWYOH5Xr6Z', nodeId: '1:198' });
  });
  it('parses url-encoded colon', () => {
    expect(
      parseFigmaUrl('https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=1%3A198').nodeId,
    ).toBe('1:198');
  });
  it('uses branch key', () => {
    expect(parseFigmaUrl('https://www.figma.com/design/AAA/branch/BBB/Name?node-id=2-3').fileKey).toBe('BBB');
  });
  it('throws on missing node-id', () => {
    expect(() => parseFigmaUrl('https://www.figma.com/design/AAA/Name')).toThrow(/node-id/);
  });
  it('throws on non-figma url', () => {
    expect(() => parseFigmaUrl('https://example.com/design/AAA/Name?node-id=1-2')).toThrow(/figma\.com/);
  });
});

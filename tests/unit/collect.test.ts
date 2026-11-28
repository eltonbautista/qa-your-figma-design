import { describe, it, expect } from 'vitest';
import { normalizeFamily } from '@/lib/page/collect';

describe('normalizeFamily', () => {
  it('strips next/font hash and fallback', () => {
    expect(normalizeFamily('__Fraunces_a1b2c3, __Fraunces_Fallback_a1b2c3, serif')).toBe('Fraunces');
  });
  it('turns underscores into spaces', () => {
    expect(normalizeFamily('__Bricolage_Grotesque_9f8e7d, sans-serif')).toBe('Bricolage Grotesque');
  });
  it('strips quotes from plain families', () => {
    expect(normalizeFamily('"Helvetica Neue", Arial')).toBe('Helvetica Neue');
  });
});

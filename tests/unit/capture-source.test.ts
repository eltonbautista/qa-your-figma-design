import { describe, it, expect } from 'vitest';
import vm from 'node:vm';
import { buildEvaluateSource } from '@/lib/page/capture';

describe('buildEvaluateSource', () => {
  it('survives esbuild keepNames __name wrapping', () => {
    const fake = Object.assign(() => [], {
      toString: () => "(n) => { const f = __name(() => n('x'), 'f'); return f(); }",
    });
    const src = buildEvaluateSource(fake as never, ((l: string) => l + '!') as never);
    expect(vm.runInNewContext(src)).toBe('x!');
  });
});

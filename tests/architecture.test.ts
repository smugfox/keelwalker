import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Proves the lint rules fire. `npm run lint` then applies them to the real files.
const eslint = new ESLint();
const errorsIn = async (code: string, filePath: string): Promise<(string | null)[]> => {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId);
};
const IMPORTS = '@typescript-eslint/no-restricted-imports';

describe('sim boundary', () => {
  it.each([
    'three', 'three/addons/controls/OrbitControls.js', 'react', 'react/jsx-runtime', 'react-dom/client',
    '@dimforge/rapier3d-compat', '../render/view', '../ui/App', '../audio/engine', '../input/keyboard',
    '../physics/rapier', '../../src/render/view',
  ])('rejects %s', async (source) => {
    expect(await errorsIn(`import * as x from '${source}';\nexport const y = x;\n`, 'src/sim/a.ts')).toContain(IMPORTS);
    expect(await errorsIn(`export * from '${source}';\n`, 'src/sim/deep/a.ts')).toContain(IMPORTS);
  });

  it('rejects dynamic imports, Math.random and browser globals', async () => {
    expect(await errorsIn(`export const x = import('three');\n`, 'src/sim/a.ts')).toContain('no-restricted-syntax');
    expect(await errorsIn('export const x = Math.random();\n', 'src/sim/a.ts')).toContain('no-restricted-properties');
    expect(await errorsIn('export const x = performance.now();\n', 'src/sim/a.ts')).toContain('no-restricted-globals');
  });

  it('covers what the sim imports', async () => {
    const code = `export * from 'three';\n`;
    expect(await errorsIn(code, 'src/data/a.ts')).toContain(IMPORTS);
    expect(await errorsIn(code, 'src/types.ts')).toContain(IMPORTS);
  });

  it('allows types and data in the sim, and Three.js in rendering', async () => {
    expect(await errorsIn(`export * from '../types';\nexport * from '../data/sim';\n`, 'src/sim/a.ts')).toEqual([]);
    expect(await errorsIn(`export * from 'three';\n`, 'src/render/a.ts')).toEqual([]);
  });
});

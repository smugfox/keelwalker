import tseslint from 'typescript-eslint';

const OUTSIDE_SIM =
  'The sim is plain TypeScript. It may import only src/sim, src/data and src/types.ts (CLAUDE.md, hard rule 1).';

export default tseslint.config(
  { ignores: ['node_modules', 'dist', 'test-results', 'playwright-report', '.claude'] },
  ...tseslint.configs.strict,
  { rules: { eqeqeq: 'error', 'no-console': ['error', { allow: ['warn', 'error'] }] } },
  { files: ['scripts/**'], rules: { 'no-console': 'off' } },
  {
    files: ['src/sim/**', 'src/data/**', 'src/types.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'three', 'three/**', 'react', 'react/**', 'react-dom', 'react-dom/**', '@dimforge/**',
                '**/render', '**/render/**', '**/ui', '**/ui/**', '**/audio', '**/audio/**',
                '**/input', '**/input/**', '**/physics', '**/physics/**',
              ],
              message: OUTSIDE_SIM,
            },
          ],
        },
      ],
      'no-restricted-syntax': ['error', { selector: 'ImportExpression', message: OUTSIDE_SIM }],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded generator in src/sim/rng.ts.' },
      ],
      'no-restricted-globals': [
        'error', 'window', 'document', 'navigator', 'performance', 'Date', 'localStorage',
        'requestAnimationFrame', 'setTimeout', 'setInterval',
      ],
    },
  },
);

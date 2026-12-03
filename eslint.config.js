// @ts-check
import { tanstackConfig } from '@tanstack/eslint-config';

export default [
  ...tanstackConfig,
  {
    ignores: [
      'dist',
      '.wrangler',
      'worker-configuration.d.ts',
      'src/routeTree.gen.ts',
      'eslint.config.js',
      'commitlint.config.js',
      'prettier.config.js',
    ],
  },
];

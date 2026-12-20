import htmlacademy from 'eslint-config-htmlacademy/react-typescript';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'test-results/**',
      '.playwright-artifacts/**',
      '.playwright-browsers/**',
      '.npm-cache/**',
      'docs/**',
      'public/**',
    ],
  },

  ...htmlacademy,

  reactHooks.configs.flat.recommended,

  {
    files: ['**/*.{jsx,tsx}'],
    rules: {
      'check-file/filename-naming-convention': [
        'error',
        {
          '**/*.{jsx,tsx,vue}': 'KEBAB_CASE',
        },
        {ignoreMiddleExtensions: true},
      ],
    },
  },

  {
    files: ['src/entities/user/@x/**'],
    rules: {
      'check-file/folder-naming-convention': 'off',
    },
  },

  {
    files: ['src/shared/ui/react-css.d.ts'],
    rules: {
      '@typescript-eslint/consistent-indexed-object-style': 'off',
    },
  },

  {
    files: ['src/shared/lib/use-yandex-map/use-yandex-map.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },
];

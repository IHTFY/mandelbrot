import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import { configs as sonarjsConfigs } from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    // The last three are old scripts the page no longer loads, kept unchanged.
    ignores: ['.local/**', 'node_modules/**', 'perturbed.js', 'scratch.js', 'script.js'],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  sonarjsConfigs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { allowDefaultCaseForExhaustiveSwitch: false, requireDefaultForNonUnion: true },
      ],
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
      ],
      complexity: ['error', 6],
      'max-depth': ['error', 2],
      'no-nested-ternary': 'error',
      'sonarjs/cognitive-complexity': ['error', 6],
    },
  },
  {
    files: ['ads.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.browser,
      },
    },
  },
  {
    files: ['mandelbrot.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...globals.browser,
      },
    },
  },
  {
    files: ['reference-worker.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...globals.worker,
      },
    },
  },
  {
    files: ['sw.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ['eslint.config.js', 'tests/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
  },
  {
    // Stubbed onto globalThis by Object.assign(globalThis, { document: ... }) in this test.
    files: ['tests/ads.test.js'],
    languageOptions: {
      globals: {
        document: 'readonly',
      },
    },
  },
  {
    // A test reads what it just built: `!` on a missing element fails on the next line anyway.
    // `node:test`'s `test()` registers a suite promise with the runner and is not awaited directly.
    files: ['tests/**/*.js'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: 'test' }] },
      ],
    },
  },
  {
    // Intentionally evaluates reference-worker.js in an isolated node:vm context.
    files: ['tests/minibrot.test.js'],
    rules: {
      'sonarjs/code-eval': 'off',
    },
  },
  // Existing JS files with checkJs type errors, tracked in #32.
  {
    files: [
      'ads.js',
      'mandelbrot.js',
      'reference-worker.js',
      'sw.js',
      'tests/ads.test.js',
      'tests/minibrot.test.js',
      'tests/pwa.test.js',
    ],
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-nocheck': 'allow-with-description', minimumDescriptionLength: 10 },
      ],
    },
  },
  // Existing ESLint violators listed by file with only the rules each file breaks, tracked in #32.
  {
    files: ['ads.js'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
    },
  },
  {
    files: ['mandelbrot.js'],
    rules: {
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'no-nested-ternary': 'off',
      'sonarjs/argument-type': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-nested-conditional': 'off',
      'sonarjs/super-linear-regex': 'off',
    },
  },
  {
    files: ['reference-worker.js'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'sonarjs/cognitive-complexity': 'off',
    },
  },
  {
    files: ['sw.js'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  {
    files: ['tests/ads.test.js'],
    rules: {
      '@typescript-eslint/no-unnecessary-condition': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      'sonarjs/different-types-comparison': 'off',
    },
  },
  {
    files: ['tests/minibrot.test.js'],
    rules: {
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      'sonarjs/null-dereference': 'off',
    },
  },
  {
    files: ['tests/pwa.test.js'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      'sonarjs/prefer-regexp-exec': 'off',
    },
  },
);

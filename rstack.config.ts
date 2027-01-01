import { pluginSass } from '@rsbuild/plugin-sass';
import { pluginTypeCheck } from '@rsbuild/plugin-type-check';
import { RsdoctorRspackPlugin } from '@rsdoctor/core';
import { define } from 'rstack';

import { readFileSync } from 'node:fs';

/**
 * The UMD name is used for the global variable name when the library
 * is included via a <script> tag.
 * DO NOT use kebab-case or snake_case for the UMD name.
 * Use camelCase or PascalCase instead.
 *
 * For example, if your library is called "my-library", you might use
 * "MyLibrary" as the UMD name.
 * Then, name might be used in the following way:
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/your-library@1.0.0/dist/index.umd.js"></script>
 * <script>
 *   const myLibrary = window.umdName;
 * </script>
 */
const umdName = 'Sf2Synth';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8')) as {
  name: string;
  description: string;
  author: {
    name: string;
    email: string;
  };
  license: string;
  version: string;
  homepage: string;
};

const buildDate = new Date().toISOString();
const bannerText = `/**
* ${pkg.name}
*
* @description ${pkg.description}
* @author ${pkg.author.name} <${pkg.author.email}>
* @license ${pkg.license}
* @version ${pkg.version}
* @see {@link ${pkg.homepage}}
*/
`;

const createBuildDefines = () => ({
  __APP_VERSION__: JSON.stringify(pkg.version),
  __BUILD_DATE__: JSON.stringify(buildDate)
});

/** Only analyze when RSDOCTOR is true, as the plugin increases the build time. */
const createRspackPlugins = () =>
  process.env.RSDOCTOR === 'true'
    ? [
        new RsdoctorRspackPlugin({
          output: {
            // Do not output the report in the dist directory.
            reportDir: '.rstack/'
          }
        })
      ]
    : [];

/**
 * Browser targets for the CSS only.
 *
 * Bootstrap 6 uses `light-dark()` for the color modes. For browsers older than these, Lightning CSS
 * replaces it with a polyfill that breaks `data-bs-theme`.
 */
const CSS_TARGETS = [
  'chrome >= 123',
  'edge >= 123',
  'firefox >= 120',
  'safari >= 17.5',
  'ios_saf >= 17.5'
];

const IGNORE_PATTERNS = [
  // AI agents skill docs.
  '**/.agents/**',
  // Build intermediate artifacts.
  '**/.cache/**',
  '**/.data/**',
  '**/.mf/**',
  '**/.nitro/**',
  '**/.nuxt/**',
  '**/.output/**',
  '**/.rsdoctor/**',
  '**/.rstack/**',
  // Test coverage reports.
  '**/coverage/**',
  '**/reports',
  '**/test-results',
  // Built artifacts.
  '**/demo/**',
  '**/dist-ssr/**',
  '**/dist/**',
  '**/docs/**',
  '**/storybook-static/**',
  // Grit (Biome Rules) source artifacts.
  '**/grit/**',
  // Node modules.
  '**/node_modules/**'
];

const APP_FILES = ['**/*.{ts,mts,tsx,js,mjs,jsx,json,jsonc,yml,yaml,mdx,vue,astro,svelte}'];
const TEST_FILES = ['**/*.{test,spec}.{ts,mts,tsx,js,mjs,jsx}'];

/**
 * Rslib (library) config
 * @see {@link https://rslib.rs/config/ | Rslib Config}
 */
define.lib({
  plugins: [pluginTypeCheck(), pluginSass()],
  banner: {
    css: bannerText,
    dts: bannerText,
    js: bannerText
  },
  bundle: true,
  syntax: 'esnext',
  output: {
    // The library needs the DOM and Web Audio API. `node` would also drop the stylesheet.
    target: 'web',
    filenameHash: false,
    filename: {
      css: 'sf2synth.css'
    }
  },
  lib: [
    {
      format: 'esm',
      dts: {
        // isolated: true,  // SWC fast_dts
        bundle: false,
        autoExtension: true,
        tsgo: true // Enable TypeScript 7 native compiler
      },
      output: {
        // The UMD build writes `sf2synth.css`. Writing it here too would make the two builds
        // overwrite each other.
        emitCss: false,
        filename: {
          js: 'index.es.js'
        },
        sourceMap: true
      }
    },
    {
      // Compatibility-only browser build. npm consumers should prefer the ESM entry
      // above, which is the default package export and the primary distribution target.
      format: 'umd',
      output: {
        // Bundle the dependencies so that a single <script> tag is enough.
        autoExternal: false,
        cleanDistPath: false,
        filename: {
          js: 'index.umd.js'
        },
        minify: true,
        sourceMap: {
          js: false,
          css: true
        }
      },
      syntax: 'es2020',
      umdName
    }
  ],
  source: {
    define: createBuildDefines(),
    tsconfigPath: './tsconfig.rslib.json'
  },
  tools: {
    lightningcssLoader: {
      targets: CSS_TARGETS
    },
    rspack: {
      plugins: createRspackPlugins()
    }
  }
});

/**
 * Rsbuild (demo site) config
 * @see {@link https://rsbuild.rs/config | Rsbuild Config}
 */
define.app({
  plugins: [pluginTypeCheck(), pluginSass()],
  output: {
    assetPrefix: './',
    distPath: {
      root: 'demo'
    },
    filenameHash: true
  },
  html: {
    template: './src-demo/index.html'
  },
  source: {
    define: createBuildDefines(),
    entry: {
      index: './src-demo/index.ts'
    },
    include: ['./src'],
    tsconfigPath: './tsconfig.rsbuild.json'
  },
  tools: {
    lightningcssLoader: {
      targets: CSS_TARGETS
    },
    rspack: {
      plugins: createRspackPlugins()
    }
  }
});

/**
 * Rstest config. The library config above is inherited automatically.
 * @see {@link https://rstest.rs/config/ | Rstest Config}
 */
define.test({
  testEnvironment: 'happy-dom',
  include: ['src/**/__tests__/**/*.spec.ts'],
  // Drawing the keyboard is slow in happy-dom, and the CI runner has a single core.
  testTimeout: 30_000,
  source: {
    tsconfigPath: './tsconfig.rstest.json'
  }
});

/**
 * Rslint config
 * @see {@link https://rslint.rs/config/ | Rslint Config}
 */
define.lint(
  ({
    importPlugin,
    js,
    jsxA11yPlugin,
    promisePlugin,
    reactHooksPlugin,
    reactPlugin,
    rstestPlugin,
    ts,
    unicornPlugin
  }) => [
    {
      ignores: IGNORE_PATTERNS
    },
    {
      languageOptions: {
        ecmaVersion: 'latest',
        parserOptions: {
          // Path aliases such as `@/` are resolved through these projects.
          project: [
            './tsconfig.node.json',
            './tsconfig.rsbuild.json',
            './tsconfig.rslib.json',
            './tsconfig.rstest.json'
          ]
        }
      }
    },

    // Base TypeScript recommended sets.
    js.configs.recommended,
    ts.configs.recommended,
    promisePlugin.configs.recommended,
    unicornPlugin.configs.recommended,
    reactPlugin.configs.recommended,
    reactHooksPlugin.configs.recommended, // Comment out this line when using Vue.
    jsxA11yPlugin.configs.recommended,

    {
      ...importPlugin.configs.recommended,
      files: APP_FILES,
      plugins: ['@typescript-eslint', 'import', 'promise', 'unicorn'],
      rules: {
        ...importPlugin.configs.recommended.rules,
        '@typescript-eslint/array-type': [
          'error',
          {
            default: 'array'
          }
        ],

        // Keep project lint behavior aligned with the previous baseline.
        '@typescript-eslint/ban-ts-comment': 'off',
        '@typescript-eslint/consistent-generic-constructors': ['error', 'type-annotation'],
        '@typescript-eslint/explicit-function-return-type': 'off',

        // Ignore intentionally unused identifiers with underscore prefix.
        '@typescript-eslint/no-unused-vars': [
          'error',
          {
            args: 'all',
            argsIgnorePattern: '^_',
            caughtErrors: 'all',
            caughtErrorsIgnorePattern: '^_',
            destructuredArrayIgnorePattern: '^_',
            ignoreRestSiblings: true,
            varsIgnorePattern: '^_'
          }
        ],
        '@typescript-eslint/triple-slash-reference': 'off',

        // Using parent traversal is prohibited in app code. Use @/ alias instead.
        'import/no-relative-parent-imports': [
          'error',
          {
            ignore: ['^@/', '^~/']
          }
        ],
        'import/order': [
          'error',
          {
            alphabetize: {
              order: 'asc'
            },
            groups: ['builtin', 'external', 'parent', 'sibling', 'index', 'object', 'type'],
            'newlines-between': 'always',
            pathGroups: [
              {
                group: 'builtin',
                pattern:
                  '{@rsbuild/**,@rsdoctor/**,@rslint/**,@rslib/*,@rspack/**,@rstest/**,rstack,rstack/**}',
                position: 'before'
              },
              {
                group: 'internal',
                pattern: '{@/**}',
                position: 'before'
              }
            ],
            pathGroupsExcludedImportTypes: ['builtin']
          }
        ],
        // File names should, in principle, be in PascalCase, with some exceptions.
        'unicorn/filename-case': 'off',

        // Style rules newly enabled by the preset bundled with Rstack.
        // Off until the existing code is updated; enable them one by one.
        'unicorn/max-nested-calls': 'off',
        'unicorn/no-for-each': 'off',
        'unicorn/no-global-object-property-assignment': 'off',
        'unicorn/no-lonely-if': 'off',
        'unicorn/no-negated-condition': 'off',
        'unicorn/no-new-array': 'off',
        'unicorn/no-useless-else': 'off',
        'unicorn/no-useless-undefined': 'off',
        'unicorn/number-literal-case': 'off',
        'unicorn/numeric-separators-style': 'off',
        'unicorn/prefer-dom-node-append': 'off',
        'unicorn/prefer-dom-node-text-content': 'off',
        'unicorn/prefer-global-this': 'off',
        'unicorn/prefer-math-trunc': 'off',
        'unicorn/prefer-optional-catch-binding': 'off',
        'unicorn/prefer-query-selector': 'off',
        'unicorn/prefer-unicode-code-point-escapes': 'off'
      }
    },

    {
      // Test files intentionally import from parent directories.
      files: TEST_FILES,
      plugins: ['@typescript-eslint', 'import', 'promise', 'unicorn', 'rstest'],
      rules: {
        ...rstestPlugin.configs.recommended.rules,
        // The demo data for the test code should preferably be of type `any`.
        '@typescript-eslint/no-explicit-any': 'warn',
        'import/no-relative-parent-imports': 'off',
        'rstest/expect-expect': ['warn', { assertFunctionNames: ['expect', 'expect*'] }]
      }
    }
  ]
);

/**
 * Prettier config
 * @see {@link https://prettier.io/docs/options | Prettier Options}
 */
define.fmt({
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: true,
  trailingComma: 'none',
  bracketSpacing: true,
  bracketSameLine: false,
  arrowParens: 'avoid',
  endOfLine: 'lf',
  // Below are Rstack options.
  // see https://rstack.rs/guide/formatting
  ignorePatterns: IGNORE_PATTERNS,
  sortPackageJson: true
});

/**
 * Commands for the staged files, run by the pre-commit hook
 * @see {@link https://rstack.rs/guide/cli/hooks | Git Hooks}
 */
define.staged({
  '*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}': ['rs lint --fix', 'rs fmt'],
  '*.{json,jsonc,md,mdx,yml,yaml,css,scss,less,html}': 'rs fmt'
});

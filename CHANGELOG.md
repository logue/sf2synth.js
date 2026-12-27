# Changelog

## [0.11.0](https://github.com/logue/sf2synth.js/releases/tag/v0.11.0)

> 28 December 2026

Changes since 0.9.0. Version 0.10 was not released.

### Breaking changes

- The files in `dist` were renamed. `import SoundFont from '@logue/sf2synth'` works as before.

  | 0.9.0                                    | 0.11.0         |
  | ---------------------------------------- | -------------- |
  | `sf2synth.es.js`                         | `index.es.js`  |
  | `sf2synth.iife.js` and `sf2synth.umd.js` | `index.umd.js` |

- With a `<script>` tag, the global variable is now `Sf2Synth.default` instead of `SoundFont`:

  ```html
  <script src="https://cdn.jsdelivr.net/npm/@logue/sf2synth@0.11.0/dist/index.umd.js"></script>
  <script>
    const SoundFont = Sf2Synth.default;
  </script>
  ```

- GM mode uses bank 128 for the drums instead of bank 127, which is now only for XG. With the Yamaha XG Sound Set, Ch.10 therefore plays `Standard_GS` in GM mode.

### Added

- TypeScript type definitions. The library has been rewritten in TypeScript.

### Fixed

- Ch.10 played a piano in GM mode with `A320U.sf2`.
- The GM, GM2, GS, and XG resets, the master volume, and the color mode messages were ignored depending on whether the SysEx had a length byte after `F0`. Both forms work now.
- No error was shown on the page when the SoundFont was invalid.

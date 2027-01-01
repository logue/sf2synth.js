# Changelog

## [0.12.2](https://github.com/logue/sf2synth.js/releases/tag/v0.12.2)

> 1 January 2027

### Fixed

- Without the `placeholder` option, loading a SoundFont removed everything on the page. The synthesizer is now added to the end of `body` in an element of its own.
- With `drawSynth: false`, the placeholder element was removed 3 seconds after loading. Now only the "Ready." message is removed, so you can load another SoundFont with the same instance.
- `WebMidiApi` never called the function given to `setLoadCallback()`.

## [0.12.1](https://github.com/logue/sf2synth.js/releases/tag/v0.12.1)

> 1 January 2027

This version fixes how SoundFonts are played, so most of them sound different from 0.12.0.

### Changed

- Most instruments are quieter, because the attenuation in the SoundFont had almost no effect before. With the Yamaha XG Sound Set, the difference is typically 4 to 5 dB, and more than 10 dB for some notes. Raise the volume of your page or your player if necessary.
- Control Change 10 (pan) with the value 0 is now hard left. It was a random position before. The part panpot SysEx messages of GS and XG still use 0 for random, as described below.
- The pan in the SoundFont has its full width, and is added to the pan of the channel instead of replacing it.

### Added

- The part panpot SysEx messages of GS (`40 1x 1C`) and XG (`08 xx 0E`). The value 0 chooses a random position for each note.

### Fixed

- Many SoundFonts, such as GeneralUser GS, played at the wrong pitch or not at all ([#10](https://github.com/logue/sf2synth.js/issues/10)). The original pitch of the samples, the layers, the velocity ranges, and the settings of the presets are now used. The modulators of SoundFonts are still not supported.
- The global zones of SoundFonts were ignored, and some notes never stopped ([#1](https://github.com/logue/sf2synth.js/issues/1)).
- A change of the pan had no effect on the notes that were already sounding ([#4](https://github.com/logue/sf2synth.js/issues/4)).
- A host page on another origin never received `link,ready` and the other messages ([#16](https://github.com/logue/sf2synth.js/issues/16)).
- Any XG part setting, such as the volume, switched the channel to the drums.
- The GS drum part messages were applied to the wrong channels.
- `sf2synth.css` did not always match its source map.

## [0.12.0](https://github.com/logue/sf2synth.js/releases/tag/v0.12.0)

> 1 January 2027

### Breaking changes

- The user interface uses Bootstrap 6 (6.0.0-alpha.2) instead of Bootstrap 5. `sf2synth.css` requires one of these browsers or later: Chrome 123, Edge 123, Firefox 120, or Safari 17.5.
- The generated elements have different class names. Update your own styles and scripts if they use the old ones:

  | 0.11.0                                            | 0.12.0                                        |
  | ------------------------------------------------- | --------------------------------------------- |
  | `form-select`, `form-select-sm`                   | `form-control`, `form-control-sm`             |
  | `form-check`, `form-check-input`                  | `form-field`, `switch`                        |
  | `alert-warning`, `alert-info`, and `alert-danger` | `theme-warning`, `theme-info`, `theme-danger` |
  | `alert-success`                                   | `theme-success`                               |

- The CSS variables of Bootstrap no longer have the `bs-` prefix. For example, `--bs-tertiary-bg` is not defined any more.
- `sf2synth.css` contains only the parts of Bootstrap that the synthesizer uses. If your page uses its grid, utilities (such as `d-flex`), or other components, load Bootstrap separately.
- The mute checkbox of each channel is now a switch with the opposite meaning: on plays the channel, and off mutes it. The `mute()` method works as before.

### Changed

- The sound switches have the colors of their channels.
- `sf2synth.css` is about half the size.
- Bootstrap is no longer installed together with this package.

### Fixed

- The `colorMode` option was ignored on creation. With the default, `auto`, the page now follows the color scheme of the system.
- The header was not aligned with the columns, especially on narrow screens.
- Muted channels were shown as not muted after another SoundFont was loaded.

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

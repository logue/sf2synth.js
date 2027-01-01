import { describe, expect, it } from 'rstack/test';

import { readFile } from 'node:fs/promises';

import { createLink, flush, send, setupPage } from './page';
import { createSoundFont, GENERATOR, playedSources, range, type TestPreset } from './setup';

setupPage();

const load = (preset: Partial<TestPreset>) => {
  const link = createLink();
  link.setupByBuffer(createSoundFont([{ bank: 0, name: 'Test', program: 0, ...preset }]));
  return link;
};
const play = async (key: number, velocity = 100) => {
  send(`midi,90,${key.toString(16)},${velocity.toString(16)}`);
  await flush();
};
/** Pitch of every sounding source, in semitones from the original pitch of the sample */
const pitches = () =>
  playedSources().map(
    ({ playbackRate }) =>
      Math.round(12 * Math.log2(playbackRate.setValueAtTime.mock.calls[0][0]) * 100) / 100
  );
const notesOf = (link: ReturnType<typeof load>) => link['synth']?.['currentNoteOn'][0] ?? [];
const pans = (link: ReturnType<typeof load>) =>
  notesOf(link).map(note => note['panner'].positionX.value);

describe('Root key', () => {
  it('is the original pitch of the sample when the zone does not override it', async () => {
    load({ instrumentZones: [[]], originalPitch: 72 });
    await play(72);
    expect(pitches()).toEqual([0]);
  });

  it('is the original pitch when the overriding root key is -1', async () => {
    load({ instrumentZones: [[[GENERATOR.OVERRIDING_ROOT_KEY, -1]]], originalPitch: 72 });
    await play(72);
    expect(pitches()).toEqual([0]);
  });

  it('is 60 for an unpitched sample', async () => {
    load({ instrumentZones: [[]], originalPitch: 255 });
    await play(62);
    expect(pitches()).toEqual([2]);
  });

  it('keeps the tuning when the scale tuning is 0', async () => {
    load({
      instrumentZones: [
        [
          [GENERATOR.SCALE_TUNING, 0],
          [GENERATOR.COARSE_TUNE, 3]
        ]
      ]
    });
    await play(80);
    expect(pitches()).toEqual([3]);
  });
});

describe('Loop offsets', () => {
  it.each([
    ['the same', 8000, 10],
    ['half the', 4000, 20]
  ])('follow a sample with %s sample rate of the context', async (_name, sampleRate, expected) => {
    load({ instrumentZones: [[[GENERATOR.START_LOOP_OFFSET, 10]]], sampleRate });
    await play(60);
    expect(playedSources()[0].loopStart * 8000).toBeCloseTo(expected);
  });
});

describe('Bundled SoundFont', () => {
  it('plays the piano of A320U.sf2 within an octave of the original pitch', async () => {
    createLink().setupByBuffer(new Uint8Array(await readFile('public/A320U.sf2')));
    await play(60);
    expect(pitches().length).toBeGreaterThan(0);
    for (const pitch of pitches()) {
      expect(Math.abs(pitch)).toBeLessThan(12);
    }
  });
});

describe('Global zones', () => {
  it('gives the default values for the zones of the instrument', async () => {
    load({
      instrumentGlobal: [[GENERATOR.COARSE_TUNE, 5]],
      instrumentZones: [
        [[GENERATOR.KEY_RANGE, range(0, 60)]],
        [
          [GENERATOR.KEY_RANGE, range(61, 127)],
          [GENERATOR.COARSE_TUNE, 1]
        ]
      ]
    });
    await play(60);
    await play(61);
    expect(pitches()).toEqual([5, 2]);
  });

  it('adds the values of the preset to those of the instrument', async () => {
    load({
      instrumentZones: [[[GENERATOR.COARSE_TUNE, 5]]],
      presetGlobal: [[GENERATOR.COARSE_TUNE, 2]],
      presetZones: [
        [[GENERATOR.KEY_RANGE, range(0, 60)]],
        [
          [GENERATOR.KEY_RANGE, range(61, 127)],
          [GENERATOR.COARSE_TUNE, -1]
        ]
      ]
    });
    await play(60);
    await play(61);
    expect(pitches()).toEqual([7, 5]);
  });
});

describe('Layers', () => {
  it('plays all zones of a key together, and stops them together', async () => {
    const link = load({ instrumentZones: [[], [[GENERATOR.COARSE_TUNE, 12]]] });
    await play(60);
    expect(pitches()).toEqual([0, 12]);

    send('midi,80,3c,00');
    expect(playedSources().every(({ stop }) => stop.mock.calls.length > 0)).toBe(true);
    expect(notesOf(link)).toHaveLength(0);
  });

  it('plays only the zones for the velocity', async () => {
    load({
      instrumentZones: [
        [[GENERATOR.VELOCITY_RANGE, range(0, 63)]],
        [
          [GENERATOR.VELOCITY_RANGE, range(64, 127)],
          [GENERATOR.COARSE_TUNE, 12]
        ]
      ]
    });
    await play(60, 63);
    await play(60, 64);
    expect(pitches()).toEqual([0, 12]);
  });

  it('applies 40% of the attenuation in centibels', async () => {
    const link = load({ instrumentZones: [[], [[GENERATOR.INITIAL_ATTENUATION, 500]]] });
    await play(60);
    const [full, attenuated] = notesOf(link).map(
      note =>
        (note['outputGainNode'].gain.setTargetAtTime as unknown as { mock: { calls: number[][] } })
          .mock.calls[0][0]
    );
    // 50 dB * 0.4 = 20 dB
    expect(attenuated / full).toBeCloseTo(0.1);
  });
});

describe('Release', () => {
  it('never ends in the past when the filter is below the envelope range', async () => {
    const link = load({
      instrumentZones: [
        [
          [GENERATOR.INITIAL_FILTER, 9000],
          [GENERATOR.MOD_ENV_TO_FILTER, 1200]
        ]
      ]
    });
    await play(60);
    const { frequency } = notesOf(link)[0]['modulator'];
    frequency.value = 20;
    send('midi,80,3c,00');

    const ramp = frequency.exponentialRampToValueAtTime as unknown as {
      mock: { calls: number[][] };
    };
    expect(ramp.mock.calls.at(-1)?.[1]).toBeGreaterThanOrEqual(0);
    expect(notesOf(link)).toHaveLength(0);
  });
});

describe('Panpot', () => {
  it('moves the notes that are already sounding', async () => {
    const link = load({});
    await play(60);
    expect(pans(link)).toEqual([0]);
    send('midi,b0,0a,7f');
    expect(pans(link)[0]).toBeCloseTo(1);
    send('midi,b0,0a,00');
    expect(pans(link)[0]).toBeCloseTo(-1);
  });

  it('does not move the notes of the other channels', async () => {
    const link = load({});
    await play(60);
    send('midi,b1,0a,7f');
    expect(pans(link)).toEqual([0]);
  });

  it('is added to the pan of the zone', async () => {
    const link = load({ instrumentZones: [[[GENERATOR.PAN, -500]], [[GENERATOR.PAN, 500]]] });
    await play(60);
    expect(pans(link)[0]).toBeCloseTo(-1);
    expect(pans(link)[1]).toBeCloseTo(1);

    send('midi,b0,0a,7f');
    expect(pans(link)[0]).toBeCloseTo(0);
    expect(pans(link)[1]).toBeCloseTo(1);
  });
});

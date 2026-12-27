/**
 * Test helpers: a Web Audio API mock, a Cache API mock, and a tiny SoundFont builder.
 */
import { rs } from 'rstack/test';

/** Sample rate of the mock. Kept low so that generating the reverb is cheap. */
const SAMPLE_RATE = 8000;

/** AudioParam that remembers the last value. */
const createParam = (initial = 0) => {
  const param = {
    value: initial,
    cancelScheduledValues: rs.fn(),
    exponentialRampToValueAtTime: rs.fn(),
    linearRampToValueAtTime: rs.fn(),
    setTargetAtTime: rs.fn(),
    setValueAtTime: rs.fn((value: number) => {
      param.value = value;
    })
  };
  return param;
};

const createNode = <T extends object>(properties: T) => ({
  // As in the Web Audio API, connect() returns the destination.
  connect: rs.fn((destination: unknown) => destination),
  disconnect: rs.fn(),
  ...properties
});

const createSource = () =>
  createNode({
    buffer: undefined as { length: number } | undefined,
    loop: false,
    loopEnd: 0,
    loopStart: 0,
    onended: undefined as (() => void) | undefined,
    playbackRate: createParam(1),
    start: rs.fn(),
    stop: rs.fn()
  });

export type MockSource = ReturnType<typeof createSource>;

/** Sources created by the notes and the synthesizer, in order of creation. */
const sources: MockSource[] = [];

/** Sources which have been started, that is, notes that make a sound. */
export const playedSources = (): MockSource[] =>
  sources.filter(source => source.start.mock.calls.length > 0);

class MockAudioContext {
  currentTime = 0;
  destination = createNode({});
  sampleRate = SAMPLE_RATE;
  state = 'running';
  close = rs.fn();
  resume = rs.fn();

  createBuffer(numberOfChannels: number, length: number, sampleRate: number) {
    const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    return {
      duration: length / sampleRate,
      getChannelData: (channel: number) => channels[channel],
      length,
      numberOfChannels,
      sampleRate
    };
  }
  createBufferSource() {
    const source = createSource();
    sources.push(source);
    return source;
  }
  createBiquadFilter() {
    return createNode({ frequency: createParam(350), Q: createParam(1), type: 'lowpass' });
  }
  createConvolver() {
    return createNode({ buffer: undefined, normalize: true });
  }
  createGain() {
    return createNode({ gain: createParam(1) });
  }
  createOscillator() {
    return createNode({ frequency: createParam(440), start: rs.fn(), stop: rs.fn(), type: 'sine' });
  }
  createPanner() {
    return createNode({
      positionX: createParam(),
      positionY: createParam(),
      positionZ: createParam()
    });
  }
}

/** Reports every observed element as visible, so that the keyboard gets updated. */
class MockIntersectionObserver {
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe(target: Element) {
    this.callback(
      [{ isIntersecting: true, target } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver
    );
  }
}

/** happy-dom exposes a plain object as `window`, which is not an instance of `Window`. */
const MockWindow = () => undefined;
Object.defineProperty(MockWindow, Symbol.hasInstance, {
  value: (value: unknown) => value === globalThis
});

/** Replaces the browser APIs that the test environment lacks. */
export const installBrowserMocks = () => {
  sources.length = 0;
  const cache = { match: rs.fn(async () => undefined), put: rs.fn(async () => undefined) };
  // happy-dom does not support the `postMessage(message, options)` form.
  const postMessage = rs.fn();
  rs.stubGlobal('postMessage', postMessage);
  rs.stubGlobal('Window', MockWindow);
  rs.stubGlobal('AudioContext', MockAudioContext);
  rs.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  rs.stubGlobal('caches', { open: rs.fn(async () => cache) });
  return { cache, postMessage };
};

const concat = (...parts: Uint8Array[]): Uint8Array =>
  new Uint8Array(parts.flatMap(part => [...part]));
const text = (value: string, size = value.length): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode(value));
  return bytes;
};
const u16 = (...values: number[]): Uint8Array =>
  new Uint8Array(values.flatMap(value => [value & 0xff, (value >> 8) & 0xff]));
const u32 = (...values: number[]): Uint8Array =>
  concat(...values.map(value => u16(value & 0xffff, value >>> 16)));
const chunk = (id: string, body: Uint8Array): Uint8Array =>
  concat(text(id), u32(body.length), body, new Uint8Array(body.length % 2));

export type TestPreset = {
  bank: number;
  name: string;
  program: number;
};

/** Generator numbers of the SoundFont specification. */
const GENERATOR = { INSTRUMENT: 41, OVERRIDING_ROOT_KEY: 58, SAMPLE_ID: 53, SAMPLE_MODES: 54 };

/** Length in samples of the preset with this index. It identifies the preset that is played. */
export const sampleLengthOf = (index: number): number => 100 + index * 10;

/**
 * Builds a minimal SoundFont. Every preset has its own instrument and its own sample.
 */
export const createSoundFont = (presets: TestPreset[]): Uint8Array => {
  const count = presets.length;
  const indexes = presets.map((_preset, index) => index);
  const starts = indexes.map(index =>
    indexes.slice(0, index).reduce((sum, previous) => sum + sampleLengthOf(previous), 0)
  );
  const total = indexes.reduce((sum, index) => sum + sampleLengthOf(index), 0);
  const presetHeader = (name: string, program: number, bank: number, bag: number) =>
    concat(text(name, 20), u16(program, bank, bag), u32(0, 0, 0));

  const pdta = concat(
    text('pdta'),
    chunk(
      'phdr',
      concat(
        ...presets.map(({ name, program, bank }, index) =>
          presetHeader(name, program, bank, index)
        ),
        presetHeader('EOP', 0, 0, count)
      )
    ),
    chunk('pbag', concat(...[...indexes, count].map(index => u16(index, 0)))),
    chunk('pmod', new Uint8Array(10)),
    chunk('pgen', concat(...indexes.map(index => u16(GENERATOR.INSTRUMENT, index)), u16(0, 0))),
    chunk(
      'inst',
      concat(
        ...presets.map(({ name }, index) => concat(text(name, 20), u16(index))),
        text('EOI', 20),
        u16(count)
      )
    ),
    chunk('ibag', concat(...[...indexes, count].map(index => u16(index * 3, 0)))),
    chunk('imod', new Uint8Array(10)),
    chunk(
      'igen',
      concat(
        ...indexes.map(index =>
          u16(
            GENERATOR.SAMPLE_MODES,
            1,
            GENERATOR.OVERRIDING_ROOT_KEY,
            60,
            // The sample ID must be the last generator of a zone.
            GENERATOR.SAMPLE_ID,
            index
          )
        ),
        u16(0, 0)
      )
    ),
    chunk(
      'shdr',
      concat(
        ...presets.map(({ name }, index) =>
          concat(
            text(name, 20),
            u32(
              starts[index],
              starts[index] + sampleLengthOf(index),
              starts[index],
              starts[index] + sampleLengthOf(index),
              SAMPLE_RATE
            ),
            new Uint8Array([60, 0]),
            u16(0, 1)
          )
        ),
        new Uint8Array(46)
      )
    )
  );

  return chunk(
    'RIFF',
    concat(
      text('sfbk'),
      chunk('LIST', concat(text('INFO'), chunk('ifil', u16(2, 1)))),
      chunk('LIST', concat(text('sdta'), chunk('smpl', new Uint8Array(total * 2)))),
      chunk('LIST', pdta)
    )
  );
};

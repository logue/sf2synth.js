/**
 * Test helpers: the page with the synthesizer, and access to its elements.
 */
import { afterEach, beforeEach, rs } from 'rstack/test';

import {
  createSoundFont,
  installBrowserMocks,
  playedSources,
  sampleLengthOf,
  type TestPreset
} from './setup';

import WebMidiLink from '@/WebMidiLink';

/** Drum channel (Ch.10), 0-indexed */
export const DRUM = 9;
const SOUNDFONT_URL = 'https://example.com/test.sf2';

const PRESETS: TestPreset[] = [
  { bank: 0, name: 'Piano', program: 0 },
  { bank: 0, name: 'Violin', program: 40 },
  { bank: 1, name: 'Wide Piano', program: 0 },
  { bank: 127, name: 'XG Drum', program: 0 },
  { bank: 128, name: 'GS Drum', program: 0 }
];
export const soundFont = createSoundFont(PRESETS);

export let placeholder: HTMLElement;
export let mocks: ReturnType<typeof installBrowserMocks>;
const links: WebMidiLink[] = [];

/** Stops the WebMidiLink from listening after the test. */
export const track = <T extends WebMidiLink>(link: T): T => {
  links.push(link);
  return link;
};
export const createLink = () => track(new WebMidiLink({ placeholder: 'wml', url: SOUNDFONT_URL }));
/** Creates a WebMidiLink with the test SoundFont loaded. */
export const createReadyLink = () => {
  const link = createLink();
  link.setupByBuffer(soundFont);
  return link;
};

/** Sends a WebMidiLink message in the same way as the host page does. */
export const send = (message: string) => {
  window.dispatchEvent(new MessageEvent('message', { data: message }));
};

export const query = <T extends HTMLElement = HTMLElement>(
  selector: string,
  root = placeholder
): T => {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Element not found: ${selector}`);
  }
  return element;
};
export const synthesizer = () => query('.synthesizer');
export const channel = (index: number) =>
  [...placeholder.querySelectorAll<HTMLElement>('.instrument > .channel')][index];
export const channels = () => Array.from({ length: 16 }, (_value, index) => index);
export const bankOf = (index: number) => query<HTMLSelectElement>('.bank > select', channel(index));
export const programOf = (index: number) =>
  query<HTMLSelectElement>('.program > select', channel(index));
export const key = (index: number, note: number) =>
  [...channel(index).querySelectorAll<HTMLElement>('.key')][note];
export const valueOf = (index: number, name: string) =>
  query(`.${name} var`, channel(index)).innerText;
/** noteOn() is async, so wait for the microtasks to finish. */
export const flush = () => new Promise(resolve => setTimeout(resolve, 0));

/** Name of the preset played by the last note. */
export const lastPlayedPreset = () => {
  const length = playedSources().at(-1)?.buffer?.length;
  return PRESETS.find((_preset, index) => sampleLengthOf(index) === length)?.name;
};

/** Creates the page and the mocks for every test, and cleans them up. */
export const setupPage = () => {
  beforeEach(() => {
    mocks = installBrowserMocks();
    document.body.innerHTML = '<div id="wml"></div>';
    placeholder = query('#wml', document.body);
    rs.spyOn(console, 'debug').mockImplementation(() => undefined);
    rs.spyOn(console, 'info').mockImplementation(() => undefined);
    rs.spyOn(console, 'error').mockImplementation(() => undefined);
    rs.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    // Stop listening, so that the messages do not reach the instances of earlier tests.
    for (const link of links.splice(0)) {
      window.removeEventListener('message', link['messageHandler']);
    }
    rs.unstubAllGlobals();
    rs.restoreAllMocks();
  });
};

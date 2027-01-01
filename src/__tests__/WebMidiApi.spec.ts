import { describe, expect, it, rs } from 'rstack/test';

import { flush, setupPage, soundFont, track } from './page';
import { playedSources } from './setup';

import WebMidiApi from '@/WebMidiApi';

setupPage();

/** Loads the test SoundFont with a MIDI device connected. */
const setup = async () => {
  const input: { onmidimessage?: (message: { data: Uint8Array }) => void } = {};
  const requestMIDIAccess = rs.fn(async () => ({ inputs: new Map([['device', input]]) }));
  rs.stubGlobal('navigator', { requestMIDIAccess });
  rs.stubGlobal(
    'fetch',
    rs.fn(async () => new Response(soundFont.slice()))
  );
  const loaded = rs.fn();
  const api = track(new WebMidiApi({ cache: false, placeholder: 'wml' }));
  api.setLoadCallback(loaded);
  await api.setup('https://example.com/test.sf2');
  return { input, loaded, requestMIDIAccess };
};

describe('WebMidiApi', () => {
  it('calls the load callback once when ready', async () => {
    const { loaded, requestMIDIAccess } = await setup();
    expect(requestMIDIAccess).toHaveBeenCalledWith({ sysex: true });
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it('plays the notes of the MIDI device', async () => {
    const { input } = await setup();
    input.onmidimessage?.({ data: new Uint8Array([0x90, 60, 100]) });
    await flush();
    expect(playedSources()).toHaveLength(1);
  });
});

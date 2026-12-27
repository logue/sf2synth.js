import { describe, expect, it } from 'rstack/test';

import { readFile } from 'node:fs/promises';

import {
  bankOf,
  channel,
  channels,
  createLink,
  createReadyLink,
  DRUM,
  flush,
  key,
  lastPlayedPreset,
  programOf,
  query,
  send,
  synthesizer,
  valueOf,
  setupPage
} from './page';
import { playedSources } from './setup';

setupPage();

const expectGmState = () => {
  expect(synthesizer().dataset.mode).toBe('GM');
  expect(query('.header .keys div').innerText).toBe('GM Mode');
  for (const index of channels()) {
    expect(bankOf(index).value).toBe(index === DRUM ? '127' : '0');
    expect(bankOf(index).disabled).toBe(true);
    expect(programOf(index).value).toBe('0');
    expect(valueOf(index, 'volume')).toBe('100');
    expect(valueOf(index, 'expression')).toBe('127');
    expect(valueOf(index, 'pitchBendSensitivity')).toBe('2');
    expect(query('.panpot', channel(index)).ariaValueNow).toBe('64');
    expect(query('.pitchBend', channel(index)).ariaValueNow).toBe('8192');
    expect(channel(index).classList.contains('hold')).toBe(false);
  }
};

describe('Initial state', () => {
  it('is the GM Level 1 default state after loading', () => {
    createReadyLink();
    expectGmState();
  });

  it('is restored by GM System On', () => {
    createReadyLink();
    send('midi,f0,43,10,4c,00,00,7e,00,f7');
    send('midi,b0,00,00');
    send('midi,b0,20,01');
    send('midi,b0,07,20');
    send('midi,b0,0b,30');
    send('midi,b0,0a,10');
    send('midi,b0,40,7f');
    send('midi,b0,65,00');
    send('midi,b0,64,00');
    send('midi,b0,06,0c');
    send('midi,c0,28');
    send('midi,e0,00,10');
    expect(valueOf(0, 'volume')).toBe('32');
    expect(valueOf(0, 'pitchBendSensitivity')).toBe('12');

    send('midi,f0,7e,7f,09,01,f7');
    expectGmState();
  });

  it('has the 128 GM instruments and a drum kit with the bundled SoundFont', async () => {
    createLink().setupByBuffer(new Uint8Array(await readFile('public/Yamaha XG Sound Set.sf2')));
    expectGmState();
    expect(programOf(0).options).toHaveLength(128);
    expect(programOf(DRUM).options.length).toBeGreaterThan(0);
  });
});

describe('Keyboard', () => {
  it.each([
    [0, 60],
    [3, 0],
    [15, 126]
  ])('plays Ch.%i key %i while it is pressed', async (index, note) => {
    createReadyLink();
    key(index, note).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await flush();

    expect(playedSources()).toHaveLength(1);
    expect(lastPlayedPreset()).toBe('Piano');
    expect(playedSources()[0].playbackRate.setValueAtTime.mock.calls[0][0]).toBeCloseTo(
      2 ** ((note - 60) / 12)
    );
    expect(key(index, note).classList.contains('note-on')).toBe(true);

    key(index, note).dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    expect(playedSources()[0].stop).toHaveBeenCalled();
    expect(key(index, note).classList.contains('note-on')).toBe(false);
  });

  it('plays the drum kit on Ch.10', async () => {
    createReadyLink();
    key(DRUM, 36).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await flush();
    expect(lastPlayedPreset()).toBe('XG Drum');
  });

  it('plays the keys under the pointer only while dragging', async () => {
    createReadyLink();
    key(0, 62).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await flush();
    expect(playedSources()).toHaveLength(0);

    key(0, 60).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    key(0, 60).dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    key(0, 62).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await flush();
    expect(playedSources()).toHaveLength(2);
  });
});

describe('Note messages', () => {
  it('starts with Note On and stops with Note Off', async () => {
    createReadyLink();
    send('midi,90,3c,64');
    await flush();
    expect(playedSources()).toHaveLength(1);
    expect(playedSources()[0].stop).not.toHaveBeenCalled();
    send('midi,80,3c,00');
    expect(playedSources()[0].stop).toHaveBeenCalled();
  });

  it('keeps the note until the hold pedal is released', async () => {
    createReadyLink();
    send('midi,b0,40,7f');
    send('midi,90,3c,64');
    await flush();
    send('midi,80,3c,00');
    expect(playedSources()[0].stop).not.toHaveBeenCalled();
    send('midi,b0,40,00');
    expect(playedSources()[0].stop).toHaveBeenCalled();
  });
});

describe('Program change', () => {
  it('switches the instrument of the channel only', async () => {
    createReadyLink();
    send('midi,c0,28');
    expect(programOf(0).value).toBe('40');
    expect(programOf(0).selectedOptions[0].textContent).toBe('041:Violin');
    expect(programOf(1).value).toBe('0');

    send('midi,90,3c,64');
    await flush();
    expect(lastPlayedPreset()).toBe('Violin');
    send('midi,91,3c,64');
    await flush();
    expect(lastPlayedPreset()).toBe('Piano');
  });

  it('switches the instrument from the select box', async () => {
    createReadyLink();
    programOf(2).value = '40';
    programOf(2).dispatchEvent(new Event('change'));
    send('midi,92,3c,64');
    await flush();
    expect(lastPlayedPreset()).toBe('Violin');
  });

  it('uses the bank select in XG mode and ignores it in GM mode', async () => {
    createReadyLink();
    const selectWidePiano = async () => {
      send('midi,b0,00,00');
      send('midi,b0,20,01');
      send('midi,c0,00');
      send('midi,90,3c,64');
      await flush();
    };
    await selectWidePiano();
    expect(lastPlayedPreset()).toBe('Piano');

    send('midi,f0,43,10,4c,00,00,7e,00,f7');
    await selectWidePiano();
    expect(lastPlayedPreset()).toBe('Wide Piano');
  });
});

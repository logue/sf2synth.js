import { describe, expect, it, rs } from 'rstack/test';

import {
  bankOf,
  channel,
  createLink,
  createReadyLink,
  DRUM,
  query,
  send,
  soundFont,
  synthesizer,
  valueOf,
  setupPage
} from './page';

import WebMidiLink from '@/WebMidiLink';

setupPage();

describe('Messages to the host', () => {
  /** The host belongs to another realm, so it is not an instance of this `Window`. */
  const createEmbeddedLink = () => {
    const postMessage = rs.fn();
    const link = createLink();
    link['window'] = { postMessage } as unknown as Window;
    link.setupByBuffer(soundFont);
    return { link, postMessage };
  };

  it('sends link,ready to a host on any origin', () => {
    const { postMessage } = createEmbeddedLink();
    expect(postMessage.mock.calls).toEqual([['link,ready', { targetOrigin: '*' }]]);
  });

  it.each([
    ['link,reqpatch', 'link,patch'],
    ['link,ready', 'link,ready'],
    ['link,progress', 'link,progress']
  ])('replies to %s on any origin', (message, reply) => {
    const { postMessage } = createEmbeddedLink();
    postMessage.mockClear();
    send(message);
    expect(postMessage.mock.calls).toEqual([[reply, { targetOrigin: '*' }]]);
  });
});

describe('Reset messages', () => {
  const RESETS = [
    ['GM System On', 'GM', '7e,7f,09,01,f7', '128'],
    ['GM2 System On', 'GM2', '7e,7f,09,03,f7', '128'],
    ['GS Reset', 'GS', '41,10,42,12,40,00,7f,00,41,f7', '128'],
    ['XG System On', 'XG', '43,10,4c,00,00,7e,00,f7', '127']
  ];
  const expectMode = (mode: string, drumBank: string) => {
    expect(synthesizer().dataset.mode).toBe(mode);
    expect(query('.header .keys div').innerText).toBe(`${mode} Mode`);
    expect(bankOf(0).disabled).toBe(mode === 'GM');
    expect(bankOf(0).value).toBe('0');
    expect(bankOf(DRUM).value).toBe(drumBank);
  };
  /** Enters a different mode first, so that the reset is known to have an effect. */
  const prepare = (link: WebMidiLink, mode: string) => {
    link['synth']?.init(mode === 'GM' ? 'XG' : 'GM');
    expect(synthesizer().dataset.mode).not.toBe(mode);
  };

  it.each(RESETS)('%s switches to %s mode', (_name, mode, body, drumBank) => {
    prepare(createReadyLink(), mode);
    send(`midi,f0,${body}`);
    expectMode(mode, drumBank);
  });

  // The SysEx events of a Standard MIDI File have the length after F0.
  it.each(RESETS)('%s with the length byte switches to %s mode', (_name, mode, body, drumBank) => {
    prepare(createReadyLink(), mode);
    send(`midi,f0,${body.split(',').length.toString(16)},${body}`);
    expectMode(mode, drumBank);
  });

  it('Reset All Controllers restores the expression and pitch bend', () => {
    createReadyLink();
    send('midi,b0,0b,30');
    send('midi,e0,00,10');
    send('midi,b0,79,00');
    expect(valueOf(0, 'expression')).toBe('127');
    expect(query('.pitchBend', channel(0)).ariaValueNow).toBe('8192');
  });

  it.each(['7f,7f,04,01,00,20,f7', '08,7f,7f,04,01,00,20,f7'])(
    'Master Volume (%s) changes the volume',
    body => {
      const link = createReadyLink();
      send(`midi,f0,${body}`);
      expect(link['synth']?.['gainMaster'].gain.value).toBe(0.25);
    }
  );

  it.each(['7d,10,00,01,02,f7', '0a,7d,10,00,01,02,f7'])(
    'the color mode message (%s) switches to dark mode',
    body => {
      createReadyLink();
      send(`midi,f0,${body}`);
      expect(document.documentElement.dataset.bsTheme).toBe('dark');
    }
  );

  it.each(['light', 'dark'] as const)('applies the %s color mode option on creation', colorMode => {
    new WebMidiLink({ colorMode, placeholder: 'wml' });
    expect(document.documentElement.dataset.bsTheme).toBe(colorMode);
  });
});

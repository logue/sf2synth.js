import { afterEach, beforeEach, describe, expect, it, rs } from 'rstack/test';

import {
  bankOf,
  channel,
  createLink,
  createReadyLink,
  DRUM,
  flush,
  query,
  send,
  soundFont,
  synthesizer,
  track,
  valueOf,
  setupPage
} from './page';

import WebMidiLink from '@/WebMidiLink';

setupPage();

describe('Placeholder', () => {
  it('is added to the end of the page when it is not given, and keeps the page', () => {
    document.body.innerHTML = '<h1>Title</h1><p>Text</p>';
    track(new WebMidiLink()).setupByBuffer(soundFont);
    const [title, text, added] = document.body.children;
    expect(document.body.children).toHaveLength(3);
    expect([title.textContent, text.textContent]).toEqual(['Title', 'Text']);
    expect(added.querySelector('.synthesizer')).not.toBeNull();
  });

  describe('without the keyboard', () => {
    beforeEach(() => {
      rs.useFakeTimers();
    });
    afterEach(() => {
      rs.useRealTimers();
    });

    it.each([[undefined], ['wml']])(
      'shows only a temporary message (placeholder: %s)',
      placeholder => {
        document.body.innerHTML = '<h1>Title</h1><div id="wml"></div>';
        const link = track(new WebMidiLink({ drawSynth: false, placeholder }));
        // It can also be used again, after the message has gone.
        for (let count = 0; count < 2; count++) {
          link.setupByBuffer(soundFont);
          expect(document.querySelectorAll('.alert.theme-success')).toHaveLength(1);
          expect(document.querySelector('.synthesizer')).toBeNull();

          rs.advanceTimersByTime(WebMidiLink.READY_DISPLAY_TIME);
          expect(document.querySelector('.alert')).toBeNull();
          expect(document.querySelector('#wml')).not.toBeNull();
          expect(document.body.textContent).toBe('Title');
        }
      }
    );
  });
});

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

describe('GS drum part', () => {
  const drumParts = (link: WebMidiLink) =>
    Array.from({ length: 16 }, (_value, index) => index).filter(
      index => link['synth']?.['percussionPart'][index]
    );

  it.each([
    ['1', 0],
    ['9', 8],
    ['a', 10],
    ['f', 15]
  ])('block %s switches the channel with index %i to the drums and back', (block, index) => {
    const link = createReadyLink();
    send(`midi,f0,41,10,42,12,40,1${block},15,01,00,f7`);
    expect(drumParts(link)).toEqual([DRUM, index].toSorted((a, b) => a - b));
    expect(bankOf(index).value).toBe('128');
    send(`midi,f0,41,10,42,12,40,1${block},15,00,00,f7`);
    expect(drumParts(link)).toEqual([DRUM]);
    expect(bankOf(index).value).toBe('0');
  });

  it('block 0 is Ch.10', () => {
    const link = createReadyLink();
    send('midi,f0,41,10,42,12,40,10,15,00,00,f7');
    expect(drumParts(link)).toEqual([]);
    send('midi,f0,41,10,42,12,40,10,15,01,00,f7');
    expect(drumParts(link)).toEqual([DRUM]);
  });

  it('is not changed by the settings of a drum instrument', () => {
    const link = createReadyLink();
    send('midi,f0,41,10,42,12,41,12,15,7f,00,f7');
    expect(drumParts(link)).toEqual([DRUM]);
  });
});

describe('Part panpot by SysEx', () => {
  const XG_RESET = 'midi,f0,43,10,4c,00,00,7e,00,f7';
  const hex = (value: number) => value.toString(16).padStart(2, '0');
  /** Block number of GS: 0 is Ch.10, 1-9 are Ch.1-9, and A-F are Ch.11-16 */
  const blockOf = (index: number) => {
    if (index === DRUM) {
      return 0;
    }
    return index < DRUM ? index + 1 : index;
  };
  const gsPan = (index: number, value: number) =>
    send(`midi,f0,41,10,42,12,40,1${blockOf(index).toString(16)},1c,${hex(value)},00,f7`);
  const xgPan = (index: number, value: number) =>
    send(`midi,f0,43,10,4c,08,${hex(index)},0e,${hex(value)},f7`);
  const MODES = [
    ['GS', gsPan],
    ['XG', xgPan]
  ] as const;

  const play = async (index = 0) => {
    send(`midi,9${index.toString(16)},3c,64`);
    await flush();
  };
  const pans = (link: WebMidiLink, index = 0) =>
    link['synth']?.['currentNoteOn'][index].map(note => note['panner'].positionX.value);
  const displayOf = (index: number) => query('.panpot', channel(index)).ariaValueNow;

  describe.each(MODES)('%s', (_mode, sendPan) => {
    it.each([0, 8, DRUM, 10, 15])('changes only the channel with index %i', index => {
      createReadyLink();
      sendPan(index, 1);
      const changed = Array.from({ length: 16 }, (_value, other) => other).filter(
        other => displayOf(other) !== '64'
      );
      expect(changed).toEqual([index]);
      expect(displayOf(index)).toBe('1');
    });

    it('moves the sounding notes', async () => {
      const link = createReadyLink();
      await play();
      sendPan(0, 127);
      expect(pans(link)?.[0]).toBeCloseTo(1);
    });

    it('0 chooses a position on either side for each note', async () => {
      const link = createReadyLink();
      const random = rs.spyOn(Math, 'random');
      sendPan(0, 0);
      random.mockReturnValue(0);
      await play();
      random.mockReturnValue(0.5);
      await play();
      random.mockReturnValue(0.999_999);
      await play();
      const [left, center, right] = pans(link) ?? [];
      expect(left).toBeCloseTo(-1);
      expect(center).toBeCloseTo(0);
      expect(right).toBeCloseTo(1);
    });

    it('0 does not move the sounding notes', async () => {
      const link = createReadyLink();
      send('midi,b0,0a,7f');
      await play();
      sendPan(0, 0);
      expect(pans(link)?.[0]).toBeCloseTo(1);
    });

    it.each([
      ['Control Change', 'midi,b0,0a,00', -1],
      ['a reset', 'midi,f0,7e,7f,09,01,f7', 0]
    ])('the random position is canceled by %s', async (_name, message, expected) => {
      const link = createReadyLink();
      sendPan(0, 0);
      send(message);
      await play();
      expect(pans(link)?.[0]).toBeCloseTo(expected);
    });
  });

  it('ignores the GS panpot of a drum instrument', () => {
    createReadyLink();
    // 41 m4 rr: panpot of the drum instrument rr. Here the key number is 1C.
    send('midi,f0,41,10,42,12,41,14,1c,7f,00,f7');
    expect(displayOf(3)).toBe('64');
  });

  describe('XG part mode', () => {
    const isDrum = (link: WebMidiLink, index: number) => link['synth']?.['percussionPart'][index];

    it('is not changed by the other parameters of the part', () => {
      const link = createReadyLink();
      send(XG_RESET);
      xgPan(0, 64);
      send('midi,f0,43,10,4c,08,00,0b,64,f7');
      expect(isDrum(link, 0)).toBe(false);
      expect(bankOf(0).value).toBe('0');
    });

    it('switches a channel to the drums and back', () => {
      const link = createReadyLink();
      send(XG_RESET);
      send('midi,f0,43,10,4c,08,00,07,01,f7');
      expect(isDrum(link, 0)).toBe(true);
      expect(bankOf(0).value).toBe('127');
      send('midi,f0,43,10,4c,08,00,07,00,f7');
      expect(isDrum(link, 0)).toBe(false);
      expect(bankOf(0).value).toBe('0');
    });

    it('keeps the bank of a channel that is already normal', () => {
      createReadyLink();
      send(XG_RESET);
      send('midi,b0,00,00');
      send('midi,b0,20,01');
      send('midi,f0,43,10,4c,08,00,07,00,f7');
      expect(bankOf(0).value).toBe('1');
    });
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

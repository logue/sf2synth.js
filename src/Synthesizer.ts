import Reverb from '@logue/reverb';

import type {
  Bank,
  BankSet,
  GeneratorMap,
  InstrumentPreset,
  SynthInstrument
} from '@/interfaces/SynthesizerInterface';
import type { GeneratorRange, GeneratorValue, SynthesizerMode } from '@/types/SynthesizerTypes';

import { CENTS_PER_OCTAVE, SEMITONE_RATIO } from '@/Constants';
import Parser from '@/SoundFontParser';
import SynthesizerNote from '@/SynthesizerNote';
import { defaultGeneratorTable, type GeneratorKey } from '@/types/GeneratorTable';
import { resolveGeneratorAmount } from '@/utility/resolveGeneratorAmount';
import { resolveZones } from '@/utility/resolveZones';

/**
 * Synthesizer Class
 *
 * @author imaya
 */
export default class Synthesizer {
  // Constants
  static readonly MIDI_CHANNELS = 16;
  static readonly MIDI_KEYS = 128;
  static readonly DEFAULT_CHANNEL_VALUE = 64;
  static readonly DEFAULT_EXPRESSION = 127;
  static readonly DEFAULT_VOLUME = 100;
  static readonly DEFAULT_PITCH_BEND_SENSITIVITY = 2;
  static readonly MASTER_VOLUME_DEFAULT = 16384;
  static readonly MASTER_VOLUME_MAX = 16383;
  static readonly MASTER_VOLUME_DIVISOR = 16384;
  static readonly BASE_VOLUME_DIVISOR = 0xffff;
  static readonly DRUM_CHANNEL = 9; // 0-indexed
  static readonly BUFFER_SIZE = 2048;
  static readonly PITCH_BEND_CENTER = 8192;
  static readonly PERCUSSION_BANK_XG = 127;
  static readonly PERCUSSION_BANK_GS = 128;
  static readonly SFX_BANK = 64;
  static readonly SFX_BANK_XG = 125;

  // Constants for SoundFont calculations
  static readonly COARSE_OFFSET_MULTIPLIER = 32768;
  static readonly BASE_FREQUENCY_HZ = 8.176; // C-1
  static readonly MIDDLE_C_NOTE = 60; // C4
  static readonly ENVELOPE_SUSTAIN_DIVISOR = 1000;
  static readonly FILTER_Q_DIVISOR = 10;
  static readonly REVERB_SEND_DIVISOR = 10;
  static readonly PAN_DIVISOR = 500;
  static readonly MODULATION_DIVISOR = 100;

  // MIDI Note numbers for percussion
  static readonly MIDI_CLOSED_HI_HAT = 42;
  static readonly MIDI_PEDAL_HI_HAT = 44;
  static readonly MIDI_OPEN_HI_HAT = 46;
  static readonly MIDI_MUTE_TRIANGLE = 80;
  static readonly MIDI_OPEN_TRIANGLE = 81;

  /** ヘッダー行の定義 */
  static readonly HEADER_TITLE = [
    'Ch.',
    'Bank',
    'Program',
    'Vol.',
    'Exp.',
    'Pan.',
    'Pitch',
    '',
    'Rev.',
    ''
  ];

  private input: Uint8Array;
  private parser: Parser | undefined;
  private bankSet: BankSet = [];
  private readonly ctx: AudioContext;
  private readonly gainMaster: GainNode;
  private readonly bufSrc: AudioBufferSourceNode;
  private readonly channelInstrument: number[];
  private readonly channelBank: number[];
  private readonly channelVolume: number[];
  private readonly channelPanpot: number[];
  private readonly channelRandomPan: boolean[];
  private readonly channelPitchBend: number[];
  private readonly channelPitchBendSensitivity: number[];
  private readonly channelExpression: number[];
  private readonly channelAttack: number[];
  private readonly channelDecay: number[];
  private readonly channelSustain: number[];
  private readonly channelRelease: number[];
  private readonly channelHold: boolean[];
  private readonly channelHarmonicContent: number[];
  private readonly channelCutOffFrequency: number[];
  private mode: SynthesizerMode;
  private programSet: string[][];
  private channelMute: boolean[];
  private readonly currentNoteOn: SynthesizerNote[][];
  private masterVolume: number;
  private percussionPart: boolean[];
  private percussionVolume: number[];
  private readonly reverb: Reverb[];
  private readonly filter: BiquadFilterNode[];
  private items: string[];
  private readonly intersection: IntersectionObserver;
  private timer?: ReturnType<typeof setTimeout>;
  private drag: boolean;
  private modulation: number[];

  private element?: HTMLDivElement;

  constructor(input: Uint8Array) {
    let i: number;
    this.input = input;
    this.parser = undefined;
    this.bankSet = [];
    this.ctx = this.getAudioContext();
    /*
    console.info(
      '[Synthesizer] constructor: AudioContext state=',
      this.ctx.state,
      'sampleRate=',
      this.ctx.sampleRate
    );
    */
    this.gainMaster = this.ctx.createGain();
    this.bufSrc = this.ctx.createBufferSource();
    this.channelInstrument = new Array(Synthesizer.MIDI_CHANNELS).fill(0);
    this.channelBank = new Array(Synthesizer.MIDI_CHANNELS).fill(0);
    this.channelBank[Synthesizer.DRUM_CHANNEL] = Synthesizer.PERCUSSION_BANK_GS;
    this.channelVolume = new Array(Synthesizer.MIDI_CHANNELS).fill(Synthesizer.DEFAULT_VOLUME);
    this.channelPanpot = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );
    this.channelRandomPan = new Array(Synthesizer.MIDI_CHANNELS).fill(false);
    this.channelPitchBend = new Array(Synthesizer.MIDI_CHANNELS).fill(0);
    this.channelPitchBendSensitivity = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_PITCH_BEND_SENSITIVITY
    );
    this.channelExpression = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_EXPRESSION
    );
    this.channelAttack = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );
    this.channelDecay = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );
    this.channelSustain = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );
    this.channelRelease = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );

    this.channelHold = new Array(Synthesizer.MIDI_CHANNELS).fill(false);
    this.channelHarmonicContent = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );
    this.channelCutOffFrequency = new Array(Synthesizer.MIDI_CHANNELS).fill(
      Synthesizer.DEFAULT_CHANNEL_VALUE
    );
    this.mode = 'GM2';
    this.programSet = [];
    this.channelMute = new Array(Synthesizer.MIDI_CHANNELS).fill(false);
    this.currentNoteOn = Array.from(
      {
        length: Synthesizer.MIDI_CHANNELS
      },
      () => []
    );
    this.masterVolume = Synthesizer.MASTER_VOLUME_DEFAULT;

    this.percussionPart = new Array(Synthesizer.MIDI_CHANNELS).fill(false);
    this.percussionPart[Synthesizer.DRUM_CHANNEL] = true;

    this.percussionVolume = new Array(Synthesizer.MIDI_KEYS).fill(Synthesizer.DEFAULT_EXPRESSION);

    this.programSet = [];

    /** リバーブエフェクト（チャンネル毎に用意する） */
    this.reverb = [];

    /** モジュレーション（ビブラート） */
    this.modulation = new Array(Synthesizer.MIDI_CHANNELS).fill(0);

    /** フィルタ */
    this.filter = [];

    for (i = 0; i < Synthesizer.MIDI_CHANNELS; ++i) {
      this.reverb[i] = new Reverb(this.ctx, {
        noise: 'violet'
      });
      // フィルタを定義
      this.filter[i] = this.ctx.createBiquadFilter();
    }

    /*
    console.info(
      '[Synthesizer] created reverb and filter nodes for',
      Synthesizer.MIDI_CHANNELS,
      'channels',
    );
    */

    /** 表示項目 */
    this.items = [];

    /** 交差していない */
    this.intersection = new IntersectionObserver(
      entries =>
        entries.forEach(entry => {
          (entry.target as HTMLElement).dataset.isIntersecting = entry.isIntersecting
            ? 'true'
            : 'false';
        }),
      {}
    );

    /** タイマーのスレッド */
    this.timer = undefined;
    /** ドラッグ中かどうか */
    this.drag = false;
  }

  private getAudioContext(): AudioContext {
    const ctx = new AudioContext();

    const resumeAudioContext = async () => {
      document.removeEventListener('touchstart', resumeAudioContext);
      document.removeEventListener('pointerdown', resumeAudioContext);
      document.removeEventListener('mousedown', resumeAudioContext);
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
          console.info('[Synthesizer] AudioContext resumed');
        } catch (error) {
          console.warn('[Synthesizer] AudioContext resume failed:', error);
        }
      }
    };

    // Defreeze AudioContext for iOS and desktop mouse gestures.
    document.addEventListener('touchstart', resumeAudioContext, {
      once: true,
      passive: true
    });
    document.addEventListener('pointerdown', resumeAudioContext, {
      once: true,
      passive: true
    });
    document.addEventListener('mousedown', resumeAudioContext, {
      once: true,
      passive: true
    });

    return ctx;
  }

  /**
   * System Reset
   *
   * @param mode 音源モード
   */
  public init(mode: SynthesizerMode = 'GM') {
    this.gainMaster.disconnect();

    this.refreshInstruments(this.input);

    this.mode = mode;

    for (let i = 0; i < Synthesizer.MIDI_CHANNELS; ++i) {
      this.setPercussionPart(i, i === 9);
      this.programChange(i, 0);
      this.volumeChange(i, 100);
      this.panpotChange(i, 64);
      this.pitchBend(i, 0x00, 0x40); // 8192
      this.pitchBendSensitivity(i, 2);
      this.hold(i, 0);
      this.expression(i, 127);
      this.bankSelectMsb(i, i === 9 ? 127 : 0);
      this.bankSelectLsb(i, i === 9 ? 127 : 0);
      this.attackTime(i, 64);
      this.decayTime(i, 64);
      this.sustainTime(i, 64);
      this.releaseTime(i, 64);
      this.harmonicContent(i, 64);
      this.cutOffFrequency(i, 64);
      this.reverbDepth(i, 40);
      this.modulationDepth(i, 0);

      this.updateBankSelect(i);
      this.updateProgramSelect(i);
    }

    this.setPercussionPart(Synthesizer.DRUM_CHANNEL, true);

    for (let i = 0; i < Synthesizer.MIDI_KEYS; ++i) {
      this.percussionVolume[i] = 127;
    }

    this.setMasterVolume(Synthesizer.MASTER_VOLUME_DEFAULT / 2);

    this.gainMaster.connect(this.ctx.destination);
    /*
    console.info(
      '[Synthesizer] init: gainMaster connected to destination, gain=',
      this.gainMaster.gain.value
    );
    */

    if (this.element) {
      const modeElement: HTMLDivElement | null = this.element.querySelector('.header .keys div');
      if (modeElement) {
        modeElement.innerText = `${mode} Mode`;
      }
      const bankSelectElement: NodeListOf<HTMLSelectElement> = this.element.querySelectorAll(
        '.instrument .bank > select'
      );

      bankSelectElement.forEach(element => {
        element.disabled = mode === 'GM';
      });
      this.element.dataset.mode = mode;
    }
  }

  /** Close AudioContext */
  public async close() {
    await this.ctx.close();
  }

  public refreshInstruments(input: Uint8Array) {
    // 古い参照を解放してメモリリークを防ぐ
    if (this.parser) {
      // 古いParserのinput参照を解放
      this.parser.input = new Uint8Array(0);
      this.parser = undefined;
    }
    // 古いbankSetを解放
    this.bankSet = [];
    // 古いinputを解放
    if (this.input) {
      this.input = new Uint8Array(0);
    }

    // 新しいSoundFontをロード
    this.input = input;
    this.parser = new Parser(input, {
      sampleRate: this.ctx.sampleRate
    });
    /*
    console.info(
      '[Synthesizer] refreshInstruments: parser created, sampleRate=',
      this.ctx.sampleRate
    );
    */
    this.bankSet = this.createAllInstruments();
    /*
    console.info(
      '[Synthesizer] refreshInstruments: bankSet size=',
      this.bankSet.length
    );
    */
  }

  public createAllInstruments(): BankSet {
    const parser = this.parser;
    if (!parser) {
      throw new Error('[Synthesizer] parser is not initialized');
    }
    parser.parse();
    const presets = parser.createPreset();
    const instruments = parser.createInstrument();
    /*
    console.info(
      '[Synthesizer] createAllInstruments: presets=',
      presets.length,
      'instruments=',
      instruments.length
    );
    */
    const banks: BankSet = [];
    let bank: Bank;
    let bankNumber: number;
    let presetNumber: number;
    let presetName: string;

    const programSet: string[][] = [];

    presets.forEach(preset => {
      presetNumber = preset.header.preset;
      bankNumber = preset.header.bank;
      presetName = preset.name.replace(/\0*$/, '');

      const presetZones = resolveZones(preset.info, 'instrument').flatMap(generator => {
        const instrument = instruments[this.getModGenAmount(generator, 'instrument') & 0xffff];
        return instrument && instrument.name.replace(/\0*$/, '') !== 'EOI'
          ? [{ generator, instrument }]
          : [];
      });
      if (presetZones.length === 0) {
        return;
      }

      // select bank
      banks[bankNumber] = banks[bankNumber] ?? [];
      bank = banks[bankNumber] ?? [];
      banks[bankNumber] = bank;
      bank[presetNumber] = {
        name: presetName
      };
      const presetEntry = bank[presetNumber];
      if (!presetEntry) {
        return;
      }

      for (const { generator, instrument } of presetZones) {
        for (const instrumentGenerator of resolveZones(instrument.info, 'sampleID')) {
          this.createNoteInfo(parser, instrumentGenerator, generator, presetEntry);
        }
      }

      if (!programSet[bankNumber]) {
        programSet[bankNumber] = [];
      }
      programSet[bankNumber][presetNumber] = presetName;
    });

    this.programSet = programSet;

    return banks;
  }

  /**
   * プリセットのゾーンとインストゥルメントのゾーンの組から、各キーの発音情報を作成
   *
   * @param parser パーサー
   * @param generator インストゥルメントのゾーン（絶対値）
   * @param presetGenerator プリセットのゾーン（インストゥルメントの値に加算する）
   * @param preset 追加先
   */
  public createNoteInfo(
    parser: Parser,
    generator: GeneratorMap,
    presetGenerator: GeneratorMap,
    preset: InstrumentPreset
  ) {
    // 符号なし16bit
    const sampleId: number = this.getModGenAmount(generator, 'sampleID') & 0xffff;
    const sampleHeader = parser.sampleHeader[sampleId];
    const sample = parser.sample[sampleId];
    if (!sampleHeader || !sample?.length) {
      // ROMのサンプルなど、波形データがファイルに含まれていない
      return;
    }

    const amount = (key: GeneratorKey): number =>
      this.getModGenAmount(generator, key) + (this.resolveAmount(presetGenerator, key) ?? 0);

    const keyRange = this.intersectRange(generator.keyRange, presetGenerator.keyRange);
    const velocityRange = this.intersectRange(generator.velRange, presetGenerator.velRange);
    if (velocityRange.lo > velocityRange.hi) {
      return;
    }

    const rootKey = this.getRootKey(generator, sampleHeader.originalPitch);
    /** サンプルを引き伸ばした場合は、オフセットも合わせる */
    const offsetMultiplier = sampleHeader.sampleMultiplier;

    // デフォルト値
    // https://www.utsbox.com/?p=2390

    /** 33: DelayVolEnv */
    const volDelay: number = amount('delayVolEnv');
    /** 34: AttackVolEnv */
    const volAttack: number = amount('attackVolEnv');
    /** 35: HoldVolEnv */
    const volHold: number = amount('holdVolEnv');
    /** 36: DecayVolEnv */
    const volDecay: number = amount('decayVolEnv');
    /** 37: SustainVolEnv */
    const volSustain: number = amount('sustainVolEnv');
    /** 38: ReleaseVolEnv */
    const volRelease: number = amount('releaseVolEnv');
    /** 25: DelayModEnv */
    const modDelay: number = amount('delayModEnv');
    /** 26: AttackModEnv */
    const modAttack: number = amount('attackModEnv');
    /** 27: HoldModEnv */
    const modHold: number = amount('holdModEnv');
    /** 28: DecayModEnv */
    const modDecay: number = amount('decayModEnv');
    /** 29: SustainModEnv */
    const modSustain: number = amount('sustainModEnv');
    /** 30: ReleaseModEnv */
    const modRelease: number = amount('releaseModEnv');
    /** 56: ScaleTuning */
    const scale: number = amount('scaleTuning') / 100;

    const tune: number = amount('coarseTune') + amount('fineTune') / 100;

    const sampleModes: number = this.getModGenAmount(generator, 'sampleModes');

    for (let i = keyRange.lo, il = keyRange.hi; i <= il; ++i) {
      const zone: SynthInstrument = {
        sample,
        velocityRange,
        sampleRate: sampleHeader.sampleRate,
        sampleModes,
        basePlaybackRate:
          SEMITONE_RATIO **
          ((i - rootKey) * scale +
            tune +
            sampleHeader.pitchCorrection / Synthesizer.MODULATION_DIVISOR),
        modEnvToPitch: amount('modEnvToPitch') / Synthesizer.MODULATION_DIVISOR,
        scaleTuning: scale,
        start:
          (this.getModGenAmount(generator, 'startAddrsCoarseOffset') *
            Synthesizer.COARSE_OFFSET_MULTIPLIER +
            this.getModGenAmount(generator, 'startAddrsOffset')) *
          offsetMultiplier,
        end:
          (this.getModGenAmount(generator, 'endAddrsCoarseOffset') *
            Synthesizer.COARSE_OFFSET_MULTIPLIER +
            this.getModGenAmount(generator, 'endAddrsOffset')) *
          offsetMultiplier,
        loopStart:
          sampleHeader.startLoop +
          (this.getModGenAmount(generator, 'startloopAddrsCoarseOffset') *
            Synthesizer.COARSE_OFFSET_MULTIPLIER +
            this.getModGenAmount(generator, 'startloopAddrsOffset')) *
            offsetMultiplier,
        loopEnd:
          sampleHeader.endLoop +
          (this.getModGenAmount(generator, 'endloopAddrsCoarseOffset') *
            Synthesizer.COARSE_OFFSET_MULTIPLIER +
            this.getModGenAmount(generator, 'endloopAddrsOffset')) *
            offsetMultiplier,
        volDelay: 2 ** (volDelay / CENTS_PER_OCTAVE),
        volAttack: 2 ** (volAttack / CENTS_PER_OCTAVE),
        volHold:
          2 ** (volHold / CENTS_PER_OCTAVE) *
          2 **
            (((Synthesizer.MIDDLE_C_NOTE - i) * amount('keynumToVolEnvHold')) / CENTS_PER_OCTAVE),
        volDecay:
          2 ** (volDecay / CENTS_PER_OCTAVE) *
          2 **
            (((Synthesizer.MIDDLE_C_NOTE - i) * amount('keynumToVolEnvDecay')) / CENTS_PER_OCTAVE),
        volSustain: this.clamp(volSustain / Synthesizer.ENVELOPE_SUSTAIN_DIVISOR, 0, 1),
        volRelease: 2 ** (volRelease / CENTS_PER_OCTAVE),
        modDelay: 2 ** (modDelay / CENTS_PER_OCTAVE),
        modAttack: 2 ** (modAttack / CENTS_PER_OCTAVE),
        modHold:
          2 ** (modHold / CENTS_PER_OCTAVE) *
          2 **
            (((Synthesizer.MIDDLE_C_NOTE - i) * amount('keynumToModEnvHold')) / CENTS_PER_OCTAVE),
        modDecay:
          2 ** (modDecay / CENTS_PER_OCTAVE) *
          2 **
            (((Synthesizer.MIDDLE_C_NOTE - i) * amount('keynumToModEnvDecay')) / CENTS_PER_OCTAVE),
        modSustain: this.clamp(modSustain / Synthesizer.ENVELOPE_SUSTAIN_DIVISOR, 0, 1),
        modRelease: 2 ** (modRelease / CENTS_PER_OCTAVE),
        initialFilterFc:
          Synthesizer.BASE_FREQUENCY_HZ * 2 ** (amount('initialFilterFc') / CENTS_PER_OCTAVE),
        modEnvToFilterFc: amount('modEnvToFilterFc') / Synthesizer.MODULATION_DIVISOR,
        initialFilterQ: amount('initialFilterQ') / Synthesizer.FILTER_Q_DIVISOR,
        reverbEffectSend: 40 / Synthesizer.REVERB_SEND_DIVISOR,
        initialAttenuation: Math.max(0, amount('initialAttenuation')),
        freqVibLFO: Synthesizer.BASE_FREQUENCY_HZ * 2 ** (amount('freqVibLFO') / CENTS_PER_OCTAVE),
        pan: this.clamp(amount('pan') / Synthesizer.PAN_DIVISOR, -1, 1)
      };
      (preset[i] ??= []).push(zone);
    }
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  /** キーやベロシティの範囲の重なる部分を取得。指定がない場合は全範囲とする。 */
  private intersectRange(a?: GeneratorRange, b?: GeneratorRange): { hi: number; lo: number } {
    return {
      hi: Math.min(a?.hi ?? 127, b?.hi ?? 127, 127),
      lo: Math.max(a?.lo ?? 0, b?.lo ?? 0)
    };
  }

  /** サンプルを元の音程で再生するキーを取得 */
  private getRootKey(generator: GeneratorMap, originalPitch: number): number {
    const overriding = this.resolveAmount(generator, 'overridingRootKey') ?? -1;
    if (overriding >= 0 && overriding <= 127) {
      return overriding;
    }
    // 255は音程のないサンプル、128~254は無効な値で、どちらも60として扱う
    return originalPitch <= 127 ? originalPitch : Synthesizer.MIDDLE_C_NOTE;
  }

  private resolveAmount(generator: GeneratorMap, key: GeneratorKey): number | undefined {
    return resolveGeneratorAmount(generator[key] as GeneratorValue | GeneratorValue[] | undefined);
  }

  getModGenAmount(generator: GeneratorMap, enumeratorType: GeneratorKey): number {
    // Try to resolve the amount from the generator value
    const amount = this.resolveAmount(generator, enumeratorType);
    if (amount !== undefined) {
      return amount;
    }

    // Fall back to default value from the generator table
    return Number(defaultGeneratorTable[enumeratorType] ?? 0);
  }

  /**
   * Start Tone Generator
   */
  start() {
    /*
    console.info(
      '[Synthesizer] start(): AudioContext state=',
      this.ctx.state,
      'bufSrc.buffer=',
      !!this.bufSrc.buffer
    );
    */
    // Starting the internal buffer source is optional — notes create their
    // own BufferSource nodes. Only start if a buffer is assigned to avoid
    // InvalidStateError when bufSrc.buffer is null.
    try {
      if (this.bufSrc.buffer) {
        this.connect();
        this.bufSrc.start(0);
        // console.info('[Synthesizer] bufSrc started');
      }
    } catch (error) {
      console.warn('[Synthesizer] bufSrc start failed:', error);
    }

    // Always ensure master volume is set so note playback has expected level
    this.setMasterVolume(Synthesizer.MASTER_VOLUME_MAX);
  }

  setMasterVolume(volume: number) {
    this.masterVolume = volume;
    this.gainMaster.gain.value = Math.min(
      1,
      Math.max(0, this.masterVolume / Synthesizer.MASTER_VOLUME_DIVISOR)
    );
  }

  /** Connect root AudioContext */
  public connect() {
    this.bufSrc.connect(this.gainMaster);
    // console.debug('[Synthesizer] bufSrc -> gainMaster connected');
  }

  /** Disconnect root AudioContext */
  public disconnect() {
    this.reverb.forEach(r => {
      r.disconnect();
    });
    this.bufSrc.disconnect(this.gainMaster);
    // eslint-disable-next-line unicorn/no-null -- WebAudio API requires null, not undefined, to clear the buffer
    this.bufSrc.buffer = null;
  }
  public drawSynth(): HTMLDivElement {
    const doc: Document = window.document;
    this.element = doc.createElement('div');
    const wrapper: HTMLDivElement = this.element;
    wrapper.className = 'synthesizer';
    const instElem: HTMLDivElement = doc.createElement('div');
    instElem.className = 'instrument';
    this.items = [
      'mute',
      'bank',
      'program',
      'volume',
      'expression',
      'panpot',
      'pitchBend',
      'pitchBendSensitivity',
      'reverbDepth',
      'keys'
    ];
    const eventStart: string = 'ontouchstart' in window ? 'touchstart' : 'mousedown';
    const eventEnd: string = 'ontouchend' in window ? 'touchend' : 'mouseup';

    for (let channel = 0; channel < Synthesizer.MIDI_CHANNELS; channel++) {
      const channelElem: HTMLDivElement = doc.createElement('div');
      channelElem.className = 'channel';
      // ホールドを無効化する処理
      channelElem.addEventListener(eventStart, () => {
        this.hold(channel, 0);
      });
      for (const item in this.items) {
        if (!Object.hasOwn(this.items, item)) {
          continue;
        }
        const itemElem: HTMLDivElement = doc.createElement('div');
        itemElem.className = this.items[item];

        switch (this.items[item]) {
          case 'mute': {
            const checkboxElement: HTMLDivElement = doc.createElement('div');
            checkboxElement.className = 'form-field';
            const switchElem: HTMLDivElement = doc.createElement('div');
            switchElem.className = 'switch switch-sm';
            // オンで発音、オフでミュート
            const checkbox: HTMLInputElement = doc.createElement('input') as HTMLInputElement;
            checkbox.ariaLabel = `Ch.${channel + 1} Sound`;
            checkbox.setAttribute('type', 'checkbox');
            checkbox.role = 'switch';
            checkbox.checked = !this.channelMute[channel];
            checkbox.id = `mute${channel}ch`;
            checkbox.value = channel.toString();
            checkbox.addEventListener(
              'change',
              (event: Event) => {
                const target = event.target as HTMLInputElement;
                this.mute(channel, !target.checked);
              },
              {
                capture: false
              }
            );
            switchElem.appendChild(checkbox);
            checkboxElement.appendChild(switchElem);
            const labelElem: HTMLLabelElement = doc.createElement('label');

            labelElem.textContent = (channel + 1).toString();
            labelElem.setAttribute('for', `mute${channel}ch`);
            checkboxElement.appendChild(labelElem);
            itemElem.appendChild(checkboxElement);
            break;
          }
          case 'bank': {
            /**  Bank select */
            const bankSelect: HTMLSelectElement = doc.createElement('select');
            bankSelect.ariaLabel = `Ch.${channel + 1} Bank Select`;
            bankSelect.className = 'form-control form-control-sm bank-select';
            bankSelect.addEventListener(
              'change',
              ((synth, ch) => event => {
                const program = channelElem.querySelector(
                  '.program select'
                ) as HTMLSelectElement | null;
                if (!program) {
                  return;
                }
                synth.bankChange(ch, Number((event.target as HTMLSelectElement).value));
                synth.programChange(ch, Number.parseInt(program.value, 10));
              })(this, channel),
              {
                capture: false
              }
            );
            itemElem.appendChild(bankSelect);
            break;
          }
          case 'program': {
            /** Program change */
            const select: HTMLSelectElement = doc.createElement('select');
            select.className = 'form-control form-control-sm';
            select.ariaLabel = `Ch.${channel + 1} Program Change`;
            select.addEventListener(
              'change',
              ((synth, ch) => (event: Event) => {
                const target = event.target as HTMLSelectElement;
                synth.programChange(ch, Number.parseInt(target.value, 10));
              })(this, channel),
              {
                capture: false
              }
            );
            itemElem.appendChild(select);
            break;
          }
          case 'volume': {
            /** @type {HTMLElement} */
            const volumeElem = document.createElement('var');
            volumeElem.ariaLabel = `Ch.${channel + 1} Volume`;
            volumeElem.innerText = '100';
            itemElem.appendChild(volumeElem);
            break;
          }
          case 'expression': {
            /** @type {HTMLElement} */
            const expressionElem: HTMLElement = document.createElement('var');
            expressionElem.ariaLabel = `Ch.${channel + 1} Expression`;
            expressionElem.innerText = '127';
            itemElem.appendChild(expressionElem);
            break;
          }
          case 'pitchBendSensitivity': {
            const pitchSensElem: HTMLElement = document.createElement('var');
            pitchSensElem.ariaLabel = `Ch.${channel + 1} Pitch Bend Sensitivity`;
            pitchSensElem.innerText = '2';
            itemElem.appendChild(pitchSensElem);
            break;
          }
          case 'reverbDepth': {
            const reverbDepthElem: HTMLElement = document.createElement('var');
            reverbDepthElem.ariaLabel = `Ch.${channel + 1} Reverb Depth`;
            reverbDepthElem.innerText = '40';
            itemElem.appendChild(reverbDepthElem);
            break;
          }
          case 'panpot': {
            const panpotOuter: HTMLDivElement = doc.createElement('div');
            panpotOuter.role = 'meter';
            panpotOuter.ariaLabel = `Ch.${channel + 1} Panpod`;
            panpotOuter.ariaValueMin = '0';
            panpotOuter.ariaValueNow = '64';
            panpotOuter.ariaValueMax = '127';
            panpotOuter.className = 'progress';
            const panpot = doc.createElement('div');
            // 緑色
            panpot.className = 'progress-bar';
            panpotOuter.appendChild(panpot);
            itemElem.appendChild(panpotOuter);
            break;
          }
          case 'pitchBend': {
            const pitchOuter: HTMLDivElement = doc.createElement('div');
            pitchOuter.className = 'progress';
            pitchOuter.role = 'meter';
            pitchOuter.ariaLabel = `Ch.${channel + 1} Pitch Bend`;
            pitchOuter.ariaValueMin = '-8192';
            pitchOuter.ariaValueNow = '0';
            pitchOuter.ariaValueMax = '8192';
            pitchOuter.className = 'progress';
            const pitch: HTMLDivElement = doc.createElement('div');
            // 黄色
            pitch.className = 'progress-bar progress-bar-animated';
            pitchOuter.appendChild(pitch);
            itemElem.appendChild(pitchOuter);
            break;
          }
          case 'keys': {
            // 鍵盤の描画
            for (let key = 0; key < 127; key++) {
              const keyElem: HTMLDivElement = doc.createElement('div');
              const n: number = key % 12;
              // 白鍵と黒鍵の色分け
              keyElem.className = 'key ' + ([1, 3, 6, 8, 10].includes(n) ? 'semitone' : 'tone');
              itemElem.appendChild(keyElem);

              // イベント割当
              keyElem.addEventListener(
                eventStart,
                ((synth, ch, k) => event => {
                  event.preventDefault();
                  synth.drag = true;
                  synth.noteOn(ch, k, 127);
                })(this, channel, key)
              );
              keyElem.addEventListener(
                'mouseover',
                ((synth, ch, k) => event => {
                  event.preventDefault();
                  if (synth.drag) {
                    synth.noteOn(ch, k, 127);
                  }
                })(this, channel, key)
              );
              keyElem.addEventListener(
                'mouseout',
                ((synth, ch, k) => event => {
                  event.preventDefault();
                  synth.noteOff(ch, k);
                })(this, channel, key)
              );
              keyElem.addEventListener(
                eventEnd,
                ((synth, ch, k) => event => {
                  event.preventDefault();
                  synth.drag = false;
                  synth.noteOff(ch, k);
                })(this, channel, key)
              );
            }
            break;
          }
        }
        channelElem.appendChild(itemElem);
      }
      instElem.appendChild(channelElem);
      this.intersection.observe(channelElem);
    }
    // ヘッダー行の描画
    const headerElem: HTMLDivElement = doc.createElement('div');
    headerElem.className = 'header';
    for (const item in this.items) {
      if (!Object.hasOwn(this.items, item)) {
        continue;
      }
      const itemElem: HTMLDivElement = doc.createElement('div');
      itemElem.className = this.items[item];
      itemElem.textContent = Synthesizer.HEADER_TITLE[item];
      // 幅が狭いときは省略表示になるため
      itemElem.title = Synthesizer.HEADER_TITLE[item];
      if (this.items[item] === 'keys') {
        // MIDI音源のLCDのテキスト領域エミュレーター
        itemElem.appendChild(document.createElement('code'));
        // GM / GS / XG表記
        itemElem.appendChild(document.createElement('div'));
      }
      headerElem.appendChild(itemElem);
    }
    instElem.prepend(headerElem);
    wrapper.appendChild(instElem);

    // ヘッダー行のリサイズ
    const ro = new ResizeObserver(_entries => {
      this.items.forEach(item => {
        const headerItem: HTMLElement | null = wrapper.querySelector(`.header .${item}`);
        const channelItem: HTMLElement | null = wrapper.querySelector(`.channel .${item}`);
        if (!headerItem || !channelItem) {
          return;
        }

        // offsetWidthは整数に丸められ、列がずれるため使わない
        headerItem.style.width = `${channelItem.getBoundingClientRect().width}px`;
      });
      const keysItem: HTMLElement | null = wrapper.querySelector('.header .keys');
      if (!keysItem) {
        return;
      }

      keysItem.style.display = document.documentElement.clientWidth <= 680 ? 'none' : 'flex';
    });
    ro.observe(wrapper);

    return wrapper;
  }

  /**
   * シンセサイザーのDOMの更新
   */
  private updateSynthElement(channel: number, key: number, velocity: number = 100) {
    if (!this.element) {
      return;
    }
    const channelElems: NodeListOf<HTMLDivElement> =
      this.element.querySelectorAll('.instrument > .channel');

    if (channelElems[channel].dataset.isIntersecting) {
      const keyElem: HTMLDivElement | null = channelElems[channel].querySelector(
        `.key:nth-child(${key + 1})`
      );
      if (!keyElem) {
        return;
      }
      if (velocity) {
        keyElem.classList.add('note-on');
        // ベロシティに応じて透過度を調整
        keyElem.style.opacity = (velocity / 127).toFixed(2);
      } else {
        if (keyElem.classList?.contains('note-on')) {
          keyElem.classList.remove('note-on');
        }
        keyElem.style.opacity = '1';
      }
    }
  }

  /**
   * Get channel element from the instrument panel
   * @param channel Channel number
   */
  private getChannelElement(channel: number): HTMLDivElement | undefined {
    if (!this.element) {
      return undefined;
    }
    return this.element.querySelectorAll('.instrument > .channel')[channel] as
      HTMLDivElement | undefined;
  }

  /**
   * Get a specific element from a channel
   * @param channel Channel number
   * @param  selector CSS selector
   */
  private getChannelChildElement(channel: number, selector: string): HTMLElement | undefined {
    const channelElem = this.getChannelElement(channel);
    return channelElem?.querySelector(selector) ?? undefined;
  }

  /**
   * バンクセレクタの選択ボックスの処理
   *
   * @param channel Channel number
   */
  updateBankSelect(channel: number) {
    const bankElement = this.getChannelChildElement(channel, '.bank > select');
    if (!bankElement) {
      return;
    }

    while (bankElement.firstChild) {
      bankElement.firstChild.remove();
    }

    for (const bankNo in this.programSet) {
      if (!Object.hasOwn(this.programSet, bankNo)) {
        continue;
      }
      const option = document.createElement('option');
      option.value = bankNo;
      option.textContent = `000${Number.parseInt(bankNo, 10)}`.slice(-3);
      bankElement.appendChild(option);
      if (Number.parseInt(bankNo, 10) === this.channelBank[channel]) {
        option.selected = true;
      }
    }
  }

  /**
   * プログラムチェンジの選択ボックスの処理
   *
   * @param channel Channel number
   */
  private updateProgramSelect(channel: number) {
    const dom = this.getChannelElement(channel);
    if (!dom) {
      return;
    }

    const bankIndex: number = this.channelBank[channel];
    const bankElement: HTMLSelectElement | null = dom.querySelector('.bank > select');
    const programElement: HTMLSelectElement | null = dom.querySelector('.program > select');
    if (!bankElement || !programElement) {
      return;
    }

    bankElement.value = this.channelBank[channel].toString();
    while (programElement.firstChild) {
      programElement.firstChild.remove();
    }

    for (const programNo in this.programSet[bankIndex]) {
      if (!Object.hasOwn(this.programSet[bankIndex], programNo)) {
        continue;
      }
      // TODO: 存在しないプログラムの場合、現状では空白になってしまう
      const programNumberString: string = `000${Number.parseInt(programNo, 10) + 1}`.slice(-3);
      const option: HTMLOptionElement = document.createElement('option');
      option.value = programNo;
      option.textContent = `${programNumberString}:${this.programSet[bankIndex][programNo]}`;
      programElement.appendChild(option);
      if (Number.parseInt(programNo, 10) === this.channelInstrument[channel]) {
        option.selected = true;
      }
    }
  }

  /**
   * 現在のモードのパーカッションバンクを取得
   *
   * SoundFontの規格ではバンク128がドラムで、127を使うのはXGのみ。
   * 音源に該当するバンクがない場合は、もう一方を使用する。
   */
  private getPercussionBank(): number {
    const [bank, alternative] =
      this.mode === 'XG'
        ? [Synthesizer.PERCUSSION_BANK_XG, Synthesizer.PERCUSSION_BANK_GS]
        : [Synthesizer.PERCUSSION_BANK_GS, Synthesizer.PERCUSSION_BANK_XG];
    return !this.bankSet[bank] && this.bankSet[alternative] ? alternative : bank;
  }

  /**
   * Get the appropriate instrument for the given channel and key
   * @param channel Channel number
   */
  private getInstrumentForChannel(channel: number): InstrumentPreset | undefined {
    const bankIndex: number = this.channelBank[channel];

    // Select bank: prefer current bank, fallback to bank 0
    // Exception: SFX (Bank 64) should not sound
    // Percussion (Bank 127~128) should use Standard Kit from bank 0
    const bank: Bank = this.bankSet[bankIndex] ?? this.bankSet[0] ?? [];

    let instrument: InstrumentPreset | undefined;

    if (typeof bank[this.channelInstrument[channel]] === 'object') {
      // Instrument exists
      instrument = bank[this.channelInstrument[channel]];
    } else if (this.percussionPart[channel]) {
      // Percussion bank selected but instrument doesn't exist: use Standard Kit
      instrument = (this.bankSet[this.getPercussionBank()] ?? [])[0];
    } else {
      // Normal instrument doesn't exist: use bank 0
      instrument = (this.bankSet[0] ?? [])[this.channelInstrument[channel]];
    }

    return instrument;
  }

  /**
   * Calculate panpot value
   * @param channel Channel number
   * @returns Normalized panpot value (-1 to 1)
   */
  private calculatePanpot(channel: number): number {
    if (this.channelRandomPan[channel]) {
      return Math.random() * 2 - 1;
    }
    const panpot = this.channelPanpot[channel] - Synthesizer.DEFAULT_CHANNEL_VALUE;
    return panpot / (panpot < 0 ? Synthesizer.DEFAULT_CHANNEL_VALUE : 63);
  }

  /**
   * Handle percussion-specific note off logic
   * @param channel Channel number
   * @param key MIDI key number
   * @param bankIndex Bank index
   * @param instrument Instrument object
   */
  private handlePercussionExclusiveNotes(
    channel: number,
    key: number,
    bankIndex: number,
    instrument: InstrumentPreset
  ) {
    if (bankIndex < Synthesizer.PERCUSSION_BANK_XG) {
      return;
    }

    // Handle hi-hat exclusivity
    if (key === Synthesizer.MIDI_CLOSED_HI_HAT || key === Synthesizer.MIDI_PEDAL_HI_HAT) {
      this.noteOff(channel, Synthesizer.MIDI_OPEN_HI_HAT);
    }

    // Handle triangle exclusivity
    if (key === Synthesizer.MIDI_MUTE_TRIANGLE) {
      this.noteOff(channel, Synthesizer.MIDI_OPEN_TRIANGLE);
    }

    // Apply percussion volume
    instrument.volume =
      ((instrument.volume ?? 1) * this.percussionVolume[key]) / Synthesizer.DEFAULT_EXPRESSION;
  }

  /**
   * ノートオン
   *
   * @param channel NoteOn するチャンネル.
   * @param key NoteOn するキー.
   * @param velocity 強さ.
   */
  public async noteOn(channel: number, key: number, velocity = 100) {
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (error) {
        console.warn('[Synthesizer] AudioContext resume failed:', error);
      }
    }

    const bankIndex = this.channelBank[channel];
    const instrument = this.getInstrumentForChannel(channel);

    // ベロシティが範囲に入っているゾーンをすべて鳴らす
    const zones = instrument?.[key]?.filter(
      ({ velocityRange }) => velocity >= velocityRange.lo && velocity <= velocityRange.hi
    );

    if (!instrument || !zones?.length) {
      console.warn(
        'instrument not found: bank=%s instrument=%s channel=%s key=%s',
        bankIndex,
        this.channelInstrument[channel],
        channel,
        key
      );
      return;
    }

    const panpot = this.calculatePanpot(channel);

    // Create note information
    const channelState = {
      channel,
      key,
      velocity,
      panpot,
      volume: this.channelVolume[channel] / Synthesizer.DEFAULT_EXPRESSION,
      pitchBend: this.channelPitchBend[channel] - Synthesizer.PITCH_BEND_CENTER,
      expression: this.channelExpression[channel],
      pitchBendSensitivity: Math.round(
        Number.isFinite(this.channelPitchBendSensitivity[channel])
          ? this.channelPitchBendSensitivity[channel]
          : Synthesizer.DEFAULT_PITCH_BEND_SENSITIVITY
      ),
      mute: this.channelMute[channel],
      releaseTime: this.channelRelease[channel],
      cutOffFrequency: this.channelCutOffFrequency[channel],
      harmonicContent: this.channelHarmonicContent[channel],
      reverb: this.reverb[channel],
      modulation: this.modulation[channel]
    };

    // Handle percussion-specific logic
    this.handlePercussionExclusiveNotes(channel, key, bankIndex, instrument);

    // Create and start the notes
    for (const zone of zones) {
      const note: SynthesizerNote = new SynthesizerNote(
        this.ctx,
        this.gainMaster,
        { ...zone, ...channelState },
        () => {
          const notes = this.currentNoteOn[channel];
          const index = notes.indexOf(note);
          if (index >= 0) {
            notes.splice(index, 1);
          }
        }
      );
      note.noteOn();
      this.currentNoteOn[channel].push(note);
    }

    this.updateSynthElement(channel, key, velocity);
  }

  /**
   * ノートオフ
   *
   * @param channel NoteOff するチャンネル.
   * @param key NoteOff するキー.
   */
  public noteOff(channel: number, key: number) {
    let i: number;
    let il: number;
    const currentNoteOn: SynthesizerNote[] = this.currentNoteOn[channel];
    let note: SynthesizerNote;
    const hold: boolean = this.channelHold[channel];

    for (i = 0, il = currentNoteOn.length; i < il; ++i) {
      note = currentNoteOn[i];
      if (note.getKey() === key) {
        note.noteOff();
        // hold している時は NoteOff にはするがリリースはしない
        if (!hold) {
          note.release();
          currentNoteOn.splice(i, 1);
          --i;
          --il;
        }
      }
    }
    this.updateSynthElement(channel, key, 0);
  }

  /**
   * ホールド（ダンパーペダル）
   *
   * @param channel ホールドするチャンネル
   * @param value 値
   */
  public hold(channel: number, value: number) {
    const currentNoteOn: SynthesizerNote[] = this.currentNoteOn[channel];
    /**  0以外はonである。 */
    this.channelHold[channel] = value > Synthesizer.DEFAULT_CHANNEL_VALUE;
    const hold: boolean = this.channelHold[channel];
    let note: SynthesizerNote;
    let i: number;
    let il: number;

    if (!hold) {
      for (i = 0, il = currentNoteOn.length; i < il; ++i) {
        note = currentNoteOn[i];
        if (note.isNoteOff()) {
          note.release();
          currentNoteOn.splice(i, 1);
          --i;
          --il;
        }
      }
    }

    const channelElement = this.getChannelElement(channel);
    if (channelElement) {
      if (this.channelHold[channel]) {
        channelElement.classList.add('hold');
      } else if (channelElement.classList.contains('hold')) {
        channelElement.classList.remove('hold');
      }
    }
  }

  /**
   * バンクセレクトMSB（GS音源/GM Level2用）
   *
   * @param channel チャンネルのバンクセレクトMSB
   * @param value 値
   */
  public bankSelectMsb(channel: number, value: number) {
    // 125より値が大きい場合、パーカッションとして処理
    this.percussionPart[channel] = value >= Synthesizer.SFX_BANK_XG;

    // 念の為バンクをリセット（モードに応じたパーカッションバンクを使用）
    this.channelBank[channel] = channel === Synthesizer.DRUM_CHANNEL ? this.getPercussionBank() : 0;

    if (this.mode === 'GM') {
      // GM音源モードのときはバンク・セレクトを無視
      return;
    } else if (this.mode === 'XG') {
      // XG音源は、MSB→LSBの優先順でバンクセレクトをする。
      if (value === Synthesizer.SFX_BANK) {
        // Bank Select MSB #64 (Voice Type: SFX)
        this.channelBank[channel] = Synthesizer.SFX_BANK_XG;
      } else if (
        value === Synthesizer.PERCUSSION_BANK_XG - 1 ||
        value === Synthesizer.PERCUSSION_BANK_XG
      ) {
        // Bank Select MSB #126 (Voice Type: Drum)
        // Bank Select MSB #127 (Voice Type: Drum)
        this.channelBank[channel] = value;
      } else if (value === 128) {
        this.channelBank[channel] = 127;
      }
    } else {
      // GS音源
      // ※チャンネル10のバンク・セレクト命令は無視する。
      this.channelBank[channel] =
        channel === Synthesizer.DRUM_CHANNEL ? this.getPercussionBank() : value;
      this.percussionPart[channel] = value === Synthesizer.PERCUSSION_BANK_GS;
    }
    this.updateBankSelect(channel);
  }

  /**
   * バンクセレクトLSB（XG音源）
   *
   * @param channel チャンネルのバンクセレクトLSB
   * @param value 値
   */
  public bankSelectLsb(channel: number, value: number) {
    // XG音源以外は処理しない
    if (this.mode !== 'XG') {
      return;
    }

    if (!this.percussionPart[channel]) {
      // ドラムパートではバンクセレクトLSB命令を無視する。
      this.channelBank[channel] = value;
    }

    this.updateBankSelect(channel);
  }

  /**
   * プログラムチェンジ
   *
   * @param channel 音色を変更するチャンネル.
   * @param instrument 音色番号.
   */
  public programChange(channel: number, instrument: number) {
    this.channelInstrument[channel] = instrument;

    this.bankChange(channel, this.channelBank[channel]);
    const select = this.getChannelChildElement(channel, '.program > select') as
      HTMLSelectElement | undefined;
    if (select) {
      select.value = instrument.toString();
    }
  }

  /**
   * バンクセレクト
   *
   * @param channel 音色を変更するチャンネル.
   * @param bank バンク・セレクト.
   */
  public bankChange(channel: number, bank: number) {
    /** パーカッションバンク */
    const percussionBank = this.getPercussionBank();
    if (this.mode === 'GM') {
      // GMの場合バンクセレクトを無効化
      bank = 0;
    }
    if (channel === Synthesizer.DRUM_CHANNEL) {
      // GS、XGフラグが立っていない（拡張音源ではない）場合は、ch10はドラム固定、それ以外は0とする。
      bank = percussionBank;
    }
    if (this.bankSet[bank]) {
      this.channelBank[channel] = bank;
    } else {
      // 存在しない場合0を選択
      this.channelBank[channel] = this.percussionPart[channel] ? percussionBank : 0;
    }
    // }

    const bankSelect = /** @type {HTMLSelectElement | undefined} */ this.getChannelChildElement(
      channel,
      '.bank > select'
    ) as HTMLSelectElement | undefined;
    if (bankSelect) {
      bankSelect.value = bank.toString();
    }
    // TODO: 厳密にはMIDI音源はプログラムチェンジがあったときに、バンク・セレクトの値が反映されるのでこの実装は正しくない。
    this.updateProgramSelect(channel);
  }

  /**
   * ボリューム
   *
   * @param channel 音量を変更するチャンネル.
   * @param volume 音量(0-127).
   */
  public volumeChange(channel: number, volume: number = 100) {
    const volumeVariable = this.getChannelChildElement(channel, '.volume var');
    if (volumeVariable) {
      volumeVariable.innerText = volume.toString();
    }

    this.channelVolume[channel] = volume;
  }

  /**
   * エクスプレッション
   *
   * @param channel 音量を変更するチャンネル.
   * @param expression 音量(0-127).
   */
  public expression(channel: number, expression: number = 127) {
    let i: number;
    let il: number;
    const currentNoteOn: SynthesizerNote[] = this.currentNoteOn[channel];

    for (i = 0, il = currentNoteOn.length; i < il; ++i) {
      currentNoteOn[i].updateExpression(expression);
    }

    const expressionVariable = this.getChannelChildElement(channel, '.expression var');
    if (expressionVariable) {
      expressionVariable.innerText = expression.toString();
    }

    this.channelExpression[channel] = expression;
  }

  /**
   * パンポット
   *
   * @param channel Panpot を変更するチャンネル.
   * @param panpot Panpot(0-127). 0は左端。
   */
  public panpotChange(channel: number, panpot: number = 64) {
    this.channelPanpot[channel] = panpot;
    this.channelRandomPan[channel] = false;

    // 発音中の音にも反映
    const normalized = this.calculatePanpot(channel);
    const currentNoteOn: SynthesizerNote[] = this.currentNoteOn[channel];
    for (const note of currentNoteOn) {
      note.updatePanpot(normalized);
    }

    this.updatePanpotElement(channel, panpot);
  }

  /**
   * パンポットをランダムにする（GS/XG音源のSysExで0が指定された場合）
   *
   * 位置は発音ごとに決める。発音中の音は動かさない。
   *
   * @param channel Panpot を変更するチャンネル.
   */
  public randomPanpot(channel: number) {
    this.channelRandomPan[channel] = true;
    this.updatePanpotElement(channel, Synthesizer.DEFAULT_CHANNEL_VALUE, 'Random');
  }

  /** パンポットの表示を更新 */
  private updatePanpotElement(channel: number, panpot: number, title = panpot.toString()) {
    const dom = this.getChannelChildElement(channel, '.panpot');
    if (dom) {
      dom.ariaValueNow = panpot.toString();
      /** @type {HTMLDivElement | null} */
      const progressBar = dom.querySelector('.progress-bar') as HTMLDivElement | null;
      if (!progressBar) {
        return;
      }
      const percentage = (panpot / Synthesizer.DEFAULT_EXPRESSION) * 100;
      progressBar.style.width = `${percentage}%`;
      progressBar.classList.remove('left', 'right');
      progressBar.title = title;
      if (panpot === Synthesizer.DEFAULT_CHANNEL_VALUE) {
        return;
      }
      dom.classList.add(panpot < 63 ? 'left' : 'right');
    }
  }

  /**
   * ピッチベンド
   *
   * @param channel ピッチベンドを変更するチャンネル.
   * @param lowerByte
   * @param higherByte
   */
  public pitchBend(channel: number, lowerByte: number, higherByte: number) {
    const bend: number = (lowerByte & 0x7f) | ((higherByte & 0x7f) << 7);
    let i: number;
    let il: number;
    const currentNoteOn: SynthesizerNote[] = this.currentNoteOn[channel];
    const calculated: number = bend - Synthesizer.PITCH_BEND_CENTER;

    for (i = 0, il = currentNoteOn.length; i < il; ++i) {
      currentNoteOn[i].updatePitchBend(calculated);
    }

    this.channelPitchBend[channel] = bend;

    if (this.element) {
      const dom: HTMLDivElement | null | undefined =
        this.getChannelDom(channel)?.querySelector('.pitchBend');
      if (!dom) {
        return;
      }
      dom.ariaValueNow = bend.toString();
      const progressBar: HTMLDivElement | null = dom.querySelector(
        '.progress-bar'
      ) as HTMLDivElement | null;
      if (!progressBar) {
        return;
      }
      progressBar.style.width = `${Math.floor((bend / 16384) * 100)}%`;
      progressBar.title = calculated.toString();
      progressBar.classList.remove('high', 'low');
      if (calculated === 0) {
        return;
      }
      progressBar.classList.add(calculated < 0 ? 'low' : 'high');
    }
  }

  /**
   * ピッチベンド・センシビリティ
   *
   * @param channel Pitch bend sensitivity を変更するチャンネル.
   * @param sensitivity
   */
  public pitchBendSensitivity(channel: number, sensitivity: number = 2) {
    // Ensure sensitivity is a valid finite number
    const validSensitivity: number = Number.isFinite(sensitivity)
      ? sensitivity
      : Synthesizer.DEFAULT_PITCH_BEND_SENSITIVITY;

    if (this.element) {
      const pitchBendSensitivityVariable: HTMLElement | null | undefined = this.getChannelDom(
        channel
      )?.querySelector('.pitchBendSensitivity > var');
      if (!pitchBendSensitivityVariable) {
        return;
      }
      pitchBendSensitivityVariable.innerText = validSensitivity.toString();
    }
    this.channelPitchBendSensitivity[channel] = validSensitivity;
  }

  /**
   * アタックタイム
   *
   * @param channel
   * @param attackTime
   */
  public attackTime(channel: number, attackTime: number) {
    this.channelAttack[channel] = attackTime;
  }

  /**
   * ディケイタイム
   *
   * @param channel
   * @param decayTime
   */
  public decayTime(channel: number, decayTime: number) {
    this.channelDecay[channel] = decayTime;
  }

  /**
   * サスティンタイム
   *
   * @param channel
   * @param sustainTime
   */
  public sustainTime(channel: number, sustainTime: number) {
    this.channelSustain[channel] = sustainTime;
  }

  /**
   * リリースタイム
   *
   * @param channel
   * @param releaseTime
   */
  public releaseTime(channel: number, releaseTime: number) {
    this.channelRelease[channel] = releaseTime;
  }

  /**
   * ハーモニックコンテント（ブライトネス）
   *
   * @param channel
   * @param value
   */
  public harmonicContent(channel: number, value: number = 64) {
    this.channelHarmonicContent[channel] = value;
  }

  /**
   * カットオフフリクエンシー
   *
   * @param channel
   * @param  value
   */
  public cutOffFrequency(channel: number, value: number = 64) {
    this.channelCutOffFrequency[channel] = value;
  }

  /**
   * リバーブエフェクト
   *
   * @param  channel
   * @param  depth
   */
  public reverbDepth(channel: number, depth: number = 40) {
    // リバーブ深度は、ドライ／ウェット比とする。
    this.reverb[channel].mix(depth / 127);

    if (this.element) {
      const reverbVariable: HTMLElement | null | undefined =
        this.getChannelDom(channel)?.querySelector('.reverbDepth var');
      if (!reverbVariable) {
        return;
      }
      reverbVariable.innerText = depth.toString();
    }
  }

  /**
   * モジュレーション（ビブラート）デプス
   *
   * @param channel
   * @param depth
   */
  public modulationDepth(channel: number, depth: number = 0) {
    if (this.element) {
      const dom = this.getChannelDom(channel)?.querySelector('.pitchBend .progress-bar');
      if (!dom) {
        return;
      }

      // モデレーターが0でないときは、ピッチに斜め線を入れる
      if (depth !== 0) {
        dom.classList.add('progress-bar-striped');
      } else {
        dom.classList.remove('progress-bar-striped');
      }
    }
    this.modulation[channel] = depth;
  }

  /**
   * @param channel Pitch bend sensitivity を取得するチャンネル.
   */
  public getPitchBendSensitivity(channel: number): number {
    return this.channelPitchBendSensitivity[channel];
  }

  /**
   * @param key
   * @param volume
   */
  public drumInstrumentLevel(key: number, volume: number) {
    this.percussionVolume[key] = volume;
  }

  /**
   * オールノートオフ
   *
   * @param channel NoteOff するチャンネル.
   */
  public allNoteOff(channel: number) {
    const currentNoteOn = this.currentNoteOn[channel];

    // ホールドを解除
    this.hold(channel, 0);

    // 再生中の音をすべて止める
    while (currentNoteOn.length > 0) {
      this.noteOff(channel, currentNoteOn[0].getKey());
    }
  }

  /**
   * オールサウンドオフ
   *
   * @param channel 音を消すチャンネル.
   */
  public allSoundOff(channel: number) {
    const currentNoteOn = this.currentNoteOn[channel];
    let note: SynthesizerNote | undefined;

    while (currentNoteOn.length > 0) {
      note = currentNoteOn.shift();
      if (!note) {
        continue;
      }
      this.noteOff(channel, note.getKey());
      note.release();
      note.disconnect();
    }

    // ホールドを解除
    this.hold(channel, 0);
  }

  /**
   * リセットオールコントロール
   *
   * @param channel リセットするチャンネル
   */
  public resetAllControl(channel: number) {
    // 実装不十分では？
    this.allNoteOff(channel);
    this.expression(channel, 127);
    this.pitchBend(channel, 0x00, 0x40);
  }

  /**
   * ミュート
   *
   * @param channel ミュートの設定を変更するチャンネル.
   * @param mute ミュートにするなら true.
   */
  public mute(channel: number, mute: boolean) {
    const currentNoteOn: SynthesizerNote[] = this.currentNoteOn[channel];
    let i: number;
    let il: number;

    this.channelMute[channel] = mute;

    if (mute) {
      for (i = 0, il = currentNoteOn.length; i < il; ++i) {
        currentNoteOn[i].disconnect();
      }
    } else {
      for (i = 0, il = currentNoteOn.length; i < il; ++i) {
        currentNoteOn[i].connect();
      }
    }
  }

  /**
   * パーカッションチャネルにする
   *
   * @param channel パーカッションチャネルとしてセットするチャンネル
   * @param sw パーカッションチャネルか通常かのスイッチ
   */
  public setPercussionPart(channel: number, sw: boolean) {
    if (sw) {
      this.channelBank[channel] = this.getPercussionBank();
    } else if (this.percussionPart[channel]) {
      this.channelBank[channel] = 0;
    }

    this.percussionPart[channel] = sw;
    this.updateBankSelect(channel);
  }

  /**
   * MIDI音源のメッセージ欄に送られるsysExを解析
   */
  public processMidiMessage(message: number[]) {
    clearTimeout(this.timer);
    if (!this.element) {
      return;
    }
    const dom: HTMLElement | null = this.element.querySelector('.header .keys code');
    if (!dom) {
      return;
    }
    dom.innerText = message.map(e => String.fromCodePoint(e)).join('');

    // 10秒後に削除
    this.timer = setTimeout(() => {
      dom.innerText = '';
    }, 50000);
  }

  private getChannelDom(channel: number): HTMLDivElement | undefined {
    if (!this.element) {
      return undefined;
    }
    const channelElems: NodeListOf<HTMLDivElement> =
      this.element.querySelectorAll('.instrument > .channel');
    return channelElems[channel];
  }
}

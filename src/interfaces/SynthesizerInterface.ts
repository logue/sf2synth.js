import type { RiffOptions } from '@/types/RiffOptions';
import type { GeneratorAmount, GeneratorRange } from '@/types/SynthesizerTypes';
import type Reverb from '@logue/reverb';

export interface ParserOptions {
  parserOption?: RiffOptions;
  sampleRate?: number;
}
export interface PresetHeader {
  bank: number;
  genre: number;
  library: number;
  morphology: number;
  preset: number;
  presetBagIndex: number;
  presetName: string;
}

export interface PresetZone {
  presetGeneratorIndex: number;
  presetModulatorIndex: number;
}

export interface InstrumentHeader {
  instrumentBagIndex: number;
  instrumentName: string;
}

export interface InstrumentZone {
  instrumentGeneratorIndex: number;
  instrumentModulatorIndex: number;
}

export interface SampleHeader {
  end: number;
  endLoop: number;
  originalPitch: number;
  pitchCorrection: number;
  sampleLink: number;
  /** How many times the sample was lengthened to reach the sample rate of the AudioContext */
  sampleMultiplier: number;
  sampleName: string;
  sampleRate: number;
  sampleType: number;
  start: number;
  startLoop: number;
}

export interface GeneratorMap {
  instrument?: GeneratorAmount;
  keyRange?: GeneratorRange;
  sampleID?: GeneratorAmount;
  velRange?: GeneratorRange;
  [key: string]: unknown;
}

export interface SynthInstrument {
  basePlaybackRate: number;
  channel?: number;
  cutOffFrequency?: number;
  end: number;
  expression?: number;
  freqVibLFO: number;
  harmonicContent?: number;
  /** Attenuation in centibels */
  initialAttenuation: number;
  initialFilterFc: number;
  initialFilterQ: number;
  key?: number;
  loopEnd: number;
  loopStart: number;
  modAttack: number;
  modDecay: number;
  modDelay: number;
  modEnvToFilterFc: number;
  modEnvToPitch: number;
  modHold: number;
  modRelease: number;
  modSustain: number;
  modulation?: number;
  mute?: boolean;
  /** Pan of the SoundFont zone (-1 to 1) */
  pan: number;
  /** Pan of the channel (-1 to 1) */
  panpot?: number;
  pitchBend?: number;
  pitchBendSensitivity?: number;
  releaseTime?: number;
  reverb?: Reverb;
  reverbEffectSend: number;
  sample: Int16Array;
  sampleModes: number;
  sampleRate: number;
  scaleTuning: number;
  start: number;
  velocity?: number;
  velocityRange: { hi: number; lo: number };
  volAttack: number;
  volDecay: number;
  volDelay: number;
  volHold: number;
  volRelease: number;
  volSustain: number;
  volume?: number;
}

export interface InstrumentPreset {
  name: string;
  volume?: number;
  /** Zones to play for each key. Several of them sound together in layers and stereo samples. */
  [key: number]: SynthInstrument[] | undefined;
}

export interface Bank extends Array<InstrumentPreset | undefined> {
  [key: number]: InstrumentPreset | undefined;
}

export interface BankSet extends Array<Bank | undefined> {
  [key: number]: Bank | undefined;
}

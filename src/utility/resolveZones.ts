import type { GeneratorMap } from '@/interfaces/SynthesizerInterface';
import type { ZoneInfo } from '@/types/SynthesizerTypes';

/**
 * Get the playable zones of a preset or an instrument.
 *
 * The first zone is the global zone when it does not refer to an instrument or a sample. Its
 * generators are the default values for the other zones. Any other zone without a reference is
 * ignored, as the SoundFont specification requires.
 *
 * @param zones The zones of the preset or the instrument
 * @param reference `instrument` for a preset, `sampleID` for an instrument
 */
export function resolveZones(
  zones: ZoneInfo[],
  reference: 'instrument' | 'sampleID'
): GeneratorMap[] {
  const first = zones[0]?.generator;
  const globalGenerator = first && !first[reference] ? first : {};

  return zones
    .filter(({ generator }) => generator[reference])
    .map(({ generator }) => ({ ...globalGenerator, ...generator }));
}

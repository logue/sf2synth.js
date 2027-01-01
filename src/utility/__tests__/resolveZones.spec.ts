import { describe, expect, it } from 'rstack/test';

import { resolveZones } from '../resolveZones';

import type { GeneratorAmount, ZoneInfo } from '@/types/SynthesizerTypes';

const zone = (generator: Record<string, GeneratorAmount>): ZoneInfo => ({
  generator: { unknown: [], ...generator },
  generatorSequence: [],
  modulator: { unknown: [] },
  modulatorSequence: []
});

describe('resolveZones', () => {
  it('returns the zones as they are when there is no global zone', () => {
    const zones = resolveZones(
      [zone({ sampleID: { amount: 0 } }), zone({ pan: { amount: 1 }, sampleID: { amount: 1 } })],
      'sampleID'
    );
    expect(zones).toMatchObject([{ sampleID: { amount: 0 } }, { sampleID: { amount: 1 } }]);
    expect(zones[0]).not.toHaveProperty('pan');
  });

  it('uses the global zone for the generators that a zone lacks', () => {
    const zones = resolveZones(
      [
        zone({ coarseTune: { amount: 5 }, pan: { amount: 100 } }),
        zone({ sampleID: { amount: 0 } }),
        zone({ pan: { amount: -100 }, sampleID: { amount: 1 } })
      ],
      'sampleID'
    );
    expect(zones).toMatchObject([
      { coarseTune: { amount: 5 }, pan: { amount: 100 } },
      { coarseTune: { amount: 5 }, pan: { amount: -100 } }
    ]);
  });

  it('ignores a zone without a reference unless it is the first one', () => {
    const zones = resolveZones(
      [zone({ instrument: { amount: 0 } }), zone({ pan: { amount: 100 } })],
      'instrument'
    );
    expect(zones).toHaveLength(1);
    expect(zones[0]).not.toHaveProperty('pan');
  });

  it('returns nothing for an empty list', () => {
    expect(resolveZones([], 'instrument')).toEqual([]);
  });
});

export type DrumSampleKind = 'kick' | 'snare' | 'stick' | 'hat';

type DrumSampleDefinition = {
  key: string;
  sources: string[];
};

function sample(key: string): DrumSampleDefinition {
  return {
    key: `drum-${key}`,
    sources: [`assets/audio/${key}.m4a`, `assets/audio/${key}.mp3`],
  };
}

export const DRUM_SAMPLES: Record<DrumSampleKind, DrumSampleDefinition[]> = {
  kick: [sample('kick-1'), sample('kick-2'), sample('kick-3')],
  snare: [sample('snare-1'), sample('snare-2'), sample('snare-3')],
  stick: [sample('stick-1'), sample('stick-2')],
  hat: [sample('hat-1'), sample('hat-2')],
};

export const ALL_DRUM_SAMPLES = Object.values(DRUM_SAMPLES).flat();

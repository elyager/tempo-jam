import { describe, expect, it } from 'vitest';
import type { DrumVoice } from '../../shared/api';
import { GENRE_ORDER } from '../../shared/rhythm';
import { GENRE_AUDIO_PROFILES, getVoiceKitProfile } from './kitProfiles';

const VOICES: DrumVoice[] = ['low', 'high'];

describe('world percussion audio kits', () => {
  it('defines distinct non-shadowed kit profiles for every genre', () => {
    GENRE_ORDER.forEach((genre) => {
      const profile = GENRE_AUDIO_PROFILES[genre];
      expect(profile.rootHz).toBeGreaterThan(0);
      expect(profile.hatRate).toBeGreaterThan(0);
      VOICES.forEach((voice) => {
        const kit = getVoiceKitProfile(genre, voice);
        expect(kit.pitchHz).toBeGreaterThan(0);
        expect(kit.decaySec).toBeGreaterThan(0);
      });
    });

    // New world percussion genres never rely exclusively on generic kick/snare sample shadowing
    expect(getVoiceKitProfile('bossa', 'high').sampleKind).toBe('stick');
    expect(getVoiceKitProfile('bossa', 'high').mode).toBe('hybrid');
    expect(getVoiceKitProfile('flamenco', 'low').mode).toBe('synth');
    expect(getVoiceKitProfile('flamenco', 'high').mode).toBe('synth');
    expect(getVoiceKitProfile('flamenco', 'high').clapBurst).toBe(true);
    expect(getVoiceKitProfile('reggaeton', 'low').mode).toBe('synth');
    expect(getVoiceKitProfile('jazz', 'high').sampleKind).toBe('hat');
    expect(getVoiceKitProfile('jazz', 'high').mode).toBe('hybrid');
  });
});

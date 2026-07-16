import * as Phaser from 'phaser';
import type { DrumVoice, GenreId, PatternDefinition } from '../../shared/api';
import { expectedOffsetMs } from '../../shared/rhythm';
import { DRUM_SAMPLES, type DrumSampleKind } from './drumSamples';

type VoiceProfile = {
  lowPitch: number;
  lowDecay: number;
  highPitch: number;
  highDecay: number;
  highNoise: number;
};

const PROFILES: Record<GenreId, VoiceProfile> = {
  reggae: {
    lowPitch: 72,
    lowDecay: 0.28,
    highPitch: 360,
    highDecay: 0.08,
    highNoise: 0.7,
  },
  salsa: {
    lowPitch: 128,
    lowDecay: 0.2,
    highPitch: 238,
    highDecay: 0.13,
    highNoise: 0.18,
  },
  samba: {
    lowPitch: 76,
    lowDecay: 0.3,
    highPitch: 410,
    highDecay: 0.07,
    highNoise: 0.8,
  },
  cumbia: {
    lowPitch: 92,
    lowDecay: 0.25,
    highPitch: 272,
    highDecay: 0.13,
    highNoise: 0.35,
  },
  funk: {
    lowPitch: 64,
    lowDecay: 0.22,
    highPitch: 210,
    highDecay: 0.11,
    highNoise: 0.85,
  },
  afrobeat: {
    lowPitch: 68,
    lowDecay: 0.24,
    highPitch: 245,
    highDecay: 0.1,
    highNoise: 0.75,
  },
};

export class RhythmAudio {
  private readonly context: AudioContext | null;
  private readonly destination: AudioNode | null;
  private readonly audioCache: Phaser.Cache.BaseCache | null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private scheduledSources: AudioScheduledSourceNode[] = [];
  private readonly sampleIndexes: Record<DrumSampleKind, number> = {
    kick: 0,
    snare: 0,
    stick: 0,
    hat: 0,
  };

  constructor(scene: Phaser.Scene, enabled: boolean) {
    this.enabled = enabled;
    if (scene.sound instanceof Phaser.Sound.WebAudioSoundManager) {
      this.context = scene.sound.context;
      this.audioCache = scene.cache.audio;
      const drumGain = this.context.createGain();
      const compressor = this.context.createDynamicsCompressor();
      drumGain.gain.value = 0.72;
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;
      drumGain.connect(compressor).connect(scene.sound.destination);
      this.destination = drumGain;
    } else {
      this.context = null;
      this.destination = null;
      this.audioCache = null;
    }
  }

  get available(): boolean {
    return this.context !== null;
  }

  get now(): number {
    return this.context?.currentTime ?? performance.now() / 1000;
  }

  async unlock(): Promise<void> {
    if (this.context?.state === 'suspended') await this.context.resume();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  cancelScheduled(): void {
    this.scheduledSources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // A source that already ended cannot be stopped again.
      }
    });
    this.scheduledSources = [];
  }

  playVoice(
    voice: DrumVoice,
    genre: GenreId,
    when = this.now,
    volume = 0.85
  ): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const sampleKind = voice === 'low' ? 'kick' : 'snare';
    if (this.playSample(sampleKind, when, volume)) return;
    const profile = PROFILES[genre];
    if (voice === 'low') {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type =
        genre === 'salsa' || genre === 'cumbia' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(profile.lowPitch * 1.8, when);
      oscillator.frequency.exponentialRampToValueAtTime(
        profile.lowPitch,
        when + profile.lowDecay
      );
      gain.gain.setValueAtTime(volume, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + profile.lowDecay);
      oscillator.connect(gain).connect(this.destination);
      oscillator.start(when);
      oscillator.stop(when + profile.lowDecay + 0.02);
      this.scheduledSources.push(oscillator);
      return;
    }

    const oscillator = this.context.createOscillator();
    const tonalGain = this.context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(profile.highPitch, when);
    tonalGain.gain.setValueAtTime(
      volume * (1 - profile.highNoise * 0.55),
      when
    );
    tonalGain.gain.exponentialRampToValueAtTime(
      0.001,
      when + profile.highDecay
    );
    oscillator.connect(tonalGain).connect(this.destination);
    oscillator.start(when);
    oscillator.stop(when + profile.highDecay + 0.02);
    this.scheduledSources.push(oscillator);

    const noise = this.context.createBufferSource();
    const noiseFilter = this.context.createBiquadFilter();
    const noiseGain = this.context.createGain();
    noise.buffer = this.getNoiseBuffer();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value =
      genre === 'salsa' || genre === 'cumbia' ? 700 : 1400;
    noiseGain.gain.setValueAtTime(volume * profile.highNoise, when);
    noiseGain.gain.exponentialRampToValueAtTime(
      0.001,
      when + profile.highDecay
    );
    noise.connect(noiseFilter).connect(noiseGain).connect(this.destination);
    noise.start(when);
    noise.stop(when + profile.highDecay + 0.02);
    this.scheduledSources.push(noise);
  }

  playTick(accent: boolean, when = this.now): void {
    if (!this.context || !this.destination || !this.enabled) return;
    if (this.playSample('stick', when, accent ? 0.34 : 0.22)) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'square';
    oscillator.frequency.value = accent ? 1180 : 880;
    gain.gain.setValueAtTime(accent ? 0.18 : 0.11, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
    oscillator.connect(gain).connect(this.destination);
    oscillator.start(when);
    oscillator.stop(when + 0.04);
    this.scheduledSources.push(oscillator);
  }

  schedulePattern(
    pattern: PatternDefinition,
    startTime: number,
    demonstrate: boolean
  ): void {
    const beatSeconds = 60 / pattern.bpm;
    for (let beat = 0; beat < pattern.beats; beat += 1) {
      this.playTick(beat % 4 === 0, startTime + beat * beatSeconds);
      const shakerSteps = pattern.subdivision === 1 ? 2 : pattern.subdivision;
      for (let subdivision = 1; subdivision < shakerSteps; subdivision += 1) {
        this.playShaker(
          startTime + (beat + subdivision / shakerSteps) * beatSeconds
        );
      }
    }
    if (!demonstrate) return;
    pattern.events.forEach((event) => {
      this.playVoice(
        event.voice,
        pattern.genre,
        startTime + expectedOffsetMs(pattern, event) / 1000,
        0.9
      );
    });
  }

  private playShaker(when: number): void {
    if (!this.context || !this.destination || !this.enabled) return;
    if (this.playSample('hat', when, 0.12)) return;
    const noise = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    noise.buffer = this.getNoiseBuffer();
    filter.type = 'highpass';
    filter.frequency.value = 4200;
    gain.gain.setValueAtTime(0.045, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.025);
    noise.connect(filter).connect(gain).connect(this.destination);
    noise.start(when);
    noise.stop(when + 0.03);
    this.scheduledSources.push(noise);
  }

  private playSample(
    kind: DrumSampleKind,
    when: number,
    volume: number
  ): boolean {
    if (!this.context || !this.destination || !this.audioCache) return false;
    const samples = DRUM_SAMPLES[kind];
    for (let offset = 0; offset < samples.length; offset += 1) {
      const index = (this.sampleIndexes[kind] + offset) % samples.length;
      const definition = samples[index];
      if (!definition) continue;
      const buffer = this.audioCache.get(definition.key);
      if (!(buffer instanceof AudioBuffer)) continue;

      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = buffer;
      gain.gain.setValueAtTime(volume, when);
      source.connect(gain).connect(this.destination);
      source.start(when);
      this.scheduledSources.push(source);
      this.sampleIndexes[kind] = (index + 1) % samples.length;
      return true;
    }
    return false;
  }

  private getNoiseBuffer(): AudioBuffer {
    if (this.noiseBuffer || !this.context) {
      if (!this.noiseBuffer) throw new Error('Audio context unavailable');
      return this.noiseBuffer;
    }
    const buffer = this.context.createBuffer(
      1,
      this.context.sampleRate,
      this.context.sampleRate
    );
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) {
      data[index] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }
}

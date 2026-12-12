import * as Phaser from 'phaser';
import type { DrumVoice, GenreId, PatternDefinition } from '../../shared/api';
import { expectedOffsetMs } from '../../shared/rhythm';
import type { GradeRank } from '../theme';
import { DRUM_SAMPLES, type DrumSampleKind } from './drumSamples';

type GenreAudioProfile = {
  lowPitch: number;
  lowDecay: number;
  highPitch: number;
  highDecay: number;
  highNoise: number;
  kickRate: number;
  snareRate: number;
  hatRate: number;
  rootHz: number;
};

const PROFILES: Record<GenreId, GenreAudioProfile> = {
  reggae: {
    lowPitch: 68,
    lowDecay: 0.28,
    highPitch: 360,
    highDecay: 0.08,
    highNoise: 0.7,
    kickRate: 0.92,
    snareRate: 1.08,
    hatRate: 0.96,
    rootHz: 110,
  },
  salsa: {
    lowPitch: 128,
    lowDecay: 0.2,
    highPitch: 245,
    highDecay: 0.12,
    highNoise: 0.22,
    kickRate: 1.14,
    snareRate: 1.18,
    hatRate: 1.08,
    rootHz: 130.81,
  },
  samba: {
    lowPitch: 76,
    lowDecay: 0.28,
    highPitch: 410,
    highDecay: 0.07,
    highNoise: 0.78,
    kickRate: 1.04,
    snareRate: 1.24,
    hatRate: 1.15,
    rootHz: 146.83,
  },
  cumbia: {
    lowPitch: 90,
    lowDecay: 0.25,
    highPitch: 272,
    highDecay: 0.13,
    highNoise: 0.35,
    kickRate: 0.98,
    snareRate: 1.12,
    hatRate: 1.02,
    rootHz: 123.47,
  },
  funk: {
    lowPitch: 62,
    lowDecay: 0.2,
    highPitch: 210,
    highDecay: 0.1,
    highNoise: 0.85,
    kickRate: 1.0,
    snareRate: 1.02,
    hatRate: 1.06,
    rootHz: 98,
  },
  afrobeat: {
    lowPitch: 68,
    lowDecay: 0.24,
    highPitch: 248,
    highDecay: 0.1,
    highNoise: 0.74,
    kickRate: 0.95,
    snareRate: 1.1,
    hatRate: 1.12,
    rootHz: 116.54,
  },
};

export class RhythmAudio {
  private readonly context: AudioContext | null;
  private readonly destination: AudioNode | null;
  private readonly audioCache: Phaser.Cache.BaseCache | null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private readonly activeSources = new Set<AudioScheduledSourceNode>();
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
      drumGain.gain.value = 0.78;
      compressor.threshold.value = -10;
      compressor.knee.value = 10;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.14;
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
    this.activeSources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Already stopped
      }
    });
    this.activeSources.clear();
  }

  playVoice(
    voice: DrumVoice,
    genre: GenreId,
    when = this.now,
    volume = 0.88
  ): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const profile = PROFILES[genre];
    const sampleKind = voice === 'low' ? 'kick' : 'snare';
    const rate = voice === 'low' ? profile.kickRate : profile.snareRate;
    if (this.playSample(sampleKind, when, volume, rate)) return;

    if (voice === 'low') {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type =
        genre === 'salsa' || genre === 'cumbia' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(profile.lowPitch * 1.85, when);
      oscillator.frequency.exponentialRampToValueAtTime(
        profile.lowPitch,
        when + profile.lowDecay
      );
      gain.gain.setValueAtTime(volume, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + profile.lowDecay);
      oscillator.connect(gain).connect(this.destination);
      oscillator.start(when);
      oscillator.stop(when + profile.lowDecay + 0.02);
      this.trackSource(oscillator);
      return;
    }

    const oscillator = this.context.createOscillator();
    const tonalGain = this.context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(profile.highPitch, when);
    tonalGain.gain.setValueAtTime(
      volume * (1 - profile.highNoise * 0.52),
      when
    );
    tonalGain.gain.exponentialRampToValueAtTime(
      0.001,
      when + profile.highDecay
    );
    oscillator.connect(tonalGain).connect(this.destination);
    oscillator.start(when);
    oscillator.stop(when + profile.highDecay + 0.02);
    this.trackSource(oscillator);

    const noise = this.context.createBufferSource();
    const noiseFilter = this.context.createBiquadFilter();
    const noiseGain = this.context.createGain();
    noise.buffer = this.getNoiseBuffer();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value =
      genre === 'salsa' || genre === 'cumbia' ? 750 : 1450;
    noiseGain.gain.setValueAtTime(volume * profile.highNoise, when);
    noiseGain.gain.exponentialRampToValueAtTime(
      0.001,
      when + profile.highDecay
    );
    noise.connect(noiseFilter).connect(noiseGain).connect(this.destination);
    noise.start(when);
    noise.stop(when + profile.highDecay + 0.02);
    this.trackSource(noise);
  }

  playTick(accent: boolean, when = this.now): void {
    if (!this.context || !this.destination || !this.enabled) return;
    if (this.playSample('stick', when, accent ? 0.36 : 0.22, accent ? 1.12 : 0.96)) {
      return;
    }
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = accent ? 1240 : 880;
    gain.gain.setValueAtTime(accent ? 0.2 : 0.12, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
    oscillator.connect(gain).connect(this.destination);
    oscillator.start(when);
    oscillator.stop(when + 0.04);
    this.trackSource(oscillator);
  }

  playUiClick(pitch = 660): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const when = this.now;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, when);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.25, when + 0.035);
    gain.gain.setValueAtTime(0.09, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
    osc.connect(gain).connect(this.destination);
    osc.start(when);
    osc.stop(when + 0.045);
    this.trackSource(osc);
  }

  playPhrasePerfect(genre: GenreId): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const when = this.now;
    const root = PROFILES[genre].rootHz * 2;
    const intervals = [1, 1.25, 1.5, 2];
    intervals.forEach((ratio, idx) => {
      if (!this.context || !this.destination) return;
      const start = when + idx * 0.045;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(root * ratio, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain).connect(this.destination);
      osc.start(start);
      osc.stop(start + 0.36);
      this.trackSource(osc);
    });
  }

  playComboMilestone(tier: number): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const when = this.now;
    const base = 523.25 * (1 + Math.min(tier, 4) * 0.12);
    [1, 1.5].forEach((ratio, idx) => {
      if (!this.context || !this.destination) return;
      const start = when + idx * 0.05;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * ratio, start);
      gain.gain.setValueAtTime(0.1, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain).connect(this.destination);
      osc.start(start);
      osc.stop(start + 0.24);
      this.trackSource(osc);
    });
  }

  playMissThud(): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const when = this.now;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, when);
    osc.frequency.exponentialRampToValueAtTime(52, when + 0.09);
    gain.gain.setValueAtTime(0.1, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.1);
    osc.connect(gain).connect(this.destination);
    osc.start(when);
    osc.stop(when + 0.11);
    this.trackSource(osc);
  }

  playResultFanfare(grade: GradeRank): void {
    if (!this.context || !this.destination || !this.enabled) return;
    const when = this.now;
    const notes =
      grade === 'S+' || grade === 'S'
        ? [523.25, 659.25, 783.99, 1046.5]
        : grade === 'A' || grade === 'B'
          ? [440, 554.37, 659.25]
          : [329.63, 392];
    notes.forEach((freq, idx) => {
      if (!this.context || !this.destination) return;
      const start = when + idx * 0.065;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.1, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain).connect(this.destination);
      osc.start(start);
      osc.stop(start + 0.4);
      this.trackSource(osc);
    });
  }

  schedulePattern(
    pattern: PatternDefinition,
    startTime: number,
    demonstrate: boolean
  ): void {
    const beatSeconds = 60 / pattern.bpm;
    const profile = PROFILES[pattern.genre];
    for (let beat = 0; beat < pattern.beats; beat += 1) {
      this.playTick(beat % 4 === 0, startTime + beat * beatSeconds);
      const shakerSteps = pattern.subdivision === 1 ? 2 : pattern.subdivision;
      for (let subdivision = 1; subdivision < shakerSteps; subdivision += 1) {
        this.playShaker(
          startTime + (beat + subdivision / shakerSteps) * beatSeconds,
          profile.hatRate
        );
      }
    }
    if (!demonstrate) return;
    pattern.events.forEach((event) => {
      this.playVoice(
        event.voice,
        pattern.genre,
        startTime + expectedOffsetMs(pattern, event) / 1000,
        0.92
      );
    });
  }

  private playShaker(when: number, rate: number): void {
    if (!this.context || !this.destination || !this.enabled) return;
    if (this.playSample('hat', when, 0.13, rate)) return;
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
    this.trackSource(noise);
  }

  private playSample(
    kind: DrumSampleKind,
    when: number,
    volume: number,
    playbackRate = 1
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
      source.playbackRate.setValueAtTime(playbackRate, when);
      gain.gain.setValueAtTime(volume, when);
      source.connect(gain).connect(this.destination);
      source.start(when);
      this.trackSource(source);
      this.sampleIndexes[kind] = (index + 1) % samples.length;
      return true;
    }
    return false;
  }

  private trackSource(source: AudioScheduledSourceNode): void {
    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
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

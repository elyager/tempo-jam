import * as Phaser from 'phaser';
import type { DrumVoice, GenreId, PatternDefinition } from '../../shared/api';
import { expectedOffsetMs } from '../../shared/rhythm';
import type { GradeRank } from '../theme';
import { DRUM_SAMPLES, type DrumSampleKind } from './drumSamples';
import {
  GENRE_AUDIO_PROFILES,
  type VoiceKitProfile,
  getVoiceKitProfile,
} from './kitProfiles';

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
    const kit = getVoiceKitProfile(genre, voice);
    let samplePlayed = false;
    if (kit.mode !== 'synth') {
      samplePlayed = this.playSample(
        kit.sampleKind,
        when,
        volume * kit.sampleVolume,
        kit.sampleRate
      );
      if (kit.mode === 'sample' && samplePlayed) return;
    }

    const synthGainScale =
      kit.mode === 'hybrid' && samplePlayed ? kit.synthVolume : 1;
    this.synthesizeVoice(voice, kit, when, volume * synthGainScale);
  }

  private synthesizeVoice(
    voice: DrumVoice,
    kit: VoiceKitProfile,
    when: number,
    volume: number
  ): void {
    if (!this.context || !this.destination) return;
    if (kit.clapBurst) {
      this.synthesizeClap(kit, when, volume);
      return;
    }

    const oscillator = this.context.createOscillator();
    const tonalGain = this.context.createGain();
    oscillator.type = kit.oscType;
    oscillator.frequency.setValueAtTime(
      kit.pitchHz * kit.startPitchMultiplier,
      when
    );
    if (kit.startPitchMultiplier !== 1) {
      oscillator.frequency.exponentialRampToValueAtTime(
        kit.pitchHz,
        when + kit.decaySec
      );
    }
    const tonalLevel =
      voice === 'low'
        ? volume
        : volume * Math.max(0.18, 1 - kit.noiseMix * 0.55);
    tonalGain.gain.setValueAtTime(tonalLevel, when);
    tonalGain.gain.exponentialRampToValueAtTime(0.001, when + kit.decaySec);
    oscillator.connect(tonalGain).connect(this.destination);
    oscillator.start(when);
    oscillator.stop(when + kit.decaySec + 0.02);
    this.trackSource(oscillator);

    if (kit.noiseMix <= 0) return;

    const noise = this.context.createBufferSource();
    const noiseFilter = this.context.createBiquadFilter();
    const noiseGain = this.context.createGain();
    noise.buffer = this.getNoiseBuffer();
    noiseFilter.type = kit.filterType;
    noiseFilter.frequency.value = kit.filterHz;
    if (kit.filterType === 'bandpass') noiseFilter.Q.value = 1.4;
    const noiseDecay = voice === 'low' ? Math.min(0.055, kit.decaySec) : kit.decaySec;
    noiseGain.gain.setValueAtTime(volume * kit.noiseMix, when);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, when + noiseDecay);
    noise.connect(noiseFilter).connect(noiseGain).connect(this.destination);
    noise.start(when);
    noise.stop(when + noiseDecay + 0.02);
    this.trackSource(noise);
  }

  private synthesizeClap(
    kit: VoiceKitProfile,
    when: number,
    volume: number
  ): void {
    if (!this.context || !this.destination) return;
    const offsets = [0, 0.011, 0.022];
    offsets.forEach((offset, index) => {
      if (!this.context || !this.destination) return;
      const start = when + offset;
      const isTail = index === offsets.length - 1;
      const duration = isTail ? kit.decaySec : 0.024;
      const noise = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      noise.buffer = this.getNoiseBuffer();
      filter.type = 'bandpass';
      filter.frequency.value = kit.filterHz;
      filter.Q.value = 1.25;
      gain.gain.setValueAtTime(volume * (isTail ? 0.92 : 0.72), start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      noise.connect(filter).connect(gain).connect(this.destination);
      noise.start(start);
      noise.stop(start + duration + 0.015);
      this.trackSource(noise);
    });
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
    const root = GENRE_AUDIO_PROFILES[genre].rootHz * 2;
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
    const profile = GENRE_AUDIO_PROFILES[pattern.genre];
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

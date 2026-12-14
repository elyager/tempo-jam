import { describe, expect, it } from 'vitest';
import {
  clampAudioOffset,
  computeBeatDeltaMs,
  formatOffsetMs,
  matchCalibrationTap,
  summarizeCalibrationDeltas,
} from './audioCalibration';

describe('audio offset calibration', () => {
  it('clamps audio offset at 1ms precision within [-100, +100]', () => {
    expect(clampAudioOffset(43.4)).toBe(43);
    expect(clampAudioOffset(-17.6)).toBe(-18);
    expect(clampAudioOffset(145)).toBe(100);
    expect(clampAudioOffset(-150)).toBe(-100);
    expect(clampAudioOffset(Number.NaN)).toBe(0);
  });

  it('computes tap deltas using tapAudioTimeMs - scheduledBeatAudioTimeMs', () => {
    expect(computeBeatDeltaMs(1062, 1000)).toBe(62);
    expect(computeBeatDeltaMs(985, 1000)).toBe(-15);
  });

  it('matches taps to the nearest unmatched scheduled beat within capture window', () => {
    const beats = [2400, 3000, 3600, 4200];
    const matched = new Set<number>();

    const tap1 = matchCalibrationTap(2452, beats, matched);
    expect(tap1).toEqual({ beatIndex: 0, deltaMs: 52 });
    matched.add(0);

    // Duplicate tap near beat 0 should not rematch beat 0
    const dup = matchCalibrationTap(2490, beats, matched);
    expect(dup).toBeNull();

    const tap2 = matchCalibrationTap(3048, beats, matched);
    expect(tap2).toEqual({ beatIndex: 1, deltaMs: 48 });
  });

  it('computes calibrated offset with trimmed mean and rejects insufficient taps', () => {
    expect(summarizeCalibrationDeltas([45]).valid).toBe(false);

    // Outlier 180ms is trimmed out when 4 taps are present
    const summary = summarizeCalibrationDeltas([46, 48, 50, 180]);
    expect(summary).toEqual({
      valid: true,
      rawAverageMs: 49,
      offsetMs: 49,
      sampleCount: 4,
    });

    // Large Bluetooth delay clamps cleanly to +100ms
    const btSummary = summarizeCalibrationDeltas([138, 142, 140, 144]);
    expect(btSummary.rawAverageMs).toBe(141);
    expect(btSummary.offsetMs).toBe(100);
    expect(formatOffsetMs(btSummary.offsetMs)).toBe('+100ms');
  });
});

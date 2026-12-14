export function clampAudioOffset(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-100, Math.min(100, Math.round(value)));
}

export const CALIBRATION_BPM = 100;
export const CALIBRATION_COUNT_IN_BEATS = 4;
export const CALIBRATION_TEST_BEATS = 4;
export const CALIBRATION_CAPTURE_WINDOW_MS = 240;

export type CalibrationTapMatch = {
  beatIndex: number;
  deltaMs: number;
};

export type CalibrationSummary = {
  valid: boolean;
  rawAverageMs: number;
  offsetMs: number;
  sampleCount: number;
};

export function computeBeatDeltaMs(
  tapAudioTimeMs: number,
  scheduledBeatAudioTimeMs: number
): number {
  return tapAudioTimeMs - scheduledBeatAudioTimeMs;
}

export function matchCalibrationTap(
  tapAudioTimeMs: number,
  scheduledBeatAudioTimesMs: number[],
  matchedBeats: Set<number>
): CalibrationTapMatch | null {
  let bestIndex = -1;
  let bestAbsDelta = Number.POSITIVE_INFINITY;
  let bestSignedDelta = 0;

  scheduledBeatAudioTimesMs.forEach((scheduledBeatAudioTimeMs, beatIndex) => {
    if (matchedBeats.has(beatIndex)) return;
    const delta = computeBeatDeltaMs(tapAudioTimeMs, scheduledBeatAudioTimeMs);
    const absDelta = Math.abs(delta);
    if (absDelta <= CALIBRATION_CAPTURE_WINDOW_MS && absDelta < bestAbsDelta) {
      bestAbsDelta = absDelta;
      bestSignedDelta = delta;
      bestIndex = beatIndex;
    }
  });

  if (bestIndex < 0) return null;
  return {
    beatIndex: bestIndex,
    deltaMs: Math.round(bestSignedDelta),
  };
}

export function summarizeCalibrationDeltas(
  deltasMs: number[]
): CalibrationSummary {
  if (deltasMs.length < 2) {
    return {
      valid: false,
      rawAverageMs: 0,
      offsetMs: 0,
      sampleCount: deltasMs.length,
    };
  }

  const sorted = [...deltasMs].sort((a, b) => a - b);
  const trimmed =
    sorted.length >= 4 ? sorted.slice(1, sorted.length - 1) : sorted;
  const total = trimmed.reduce((sum, value) => sum + value, 0);
  const rawAverageMs = Math.round(total / trimmed.length);
  return {
    valid: true,
    rawAverageMs,
    offsetMs: clampAudioOffset(rawAverageMs),
    sampleCount: deltasMs.length,
  };
}

export function formatOffsetMs(offsetMs: number): string {
  return `${offsetMs >= 0 ? '+' : ''}${offsetMs}ms`;
}

import { telemetry } from '@devvit/analytics/client/reddit';

function ignoreTelemetryFailure(error: unknown): void {
  console.warn('TempoJam telemetry was not recorded:', error);
}

export function recordAppReady(): void {
  void telemetry.appReady().catch(ignoreTelemetryFailure);
}

export function startPlayJourney(actionDetails: string): void {
  void telemetry
    .startJourney()
    .then(() =>
      telemetry.interaction({ action: 'play_start', actionDetails })
    )
    .catch(ignoreTelemetryFailure);
}

export function recordSocialInteraction(
  action: 'score_share' | 'community_join'
): void {
  void telemetry.interaction({ action }).catch(ignoreTelemetryFailure);
}

export function recordNextDayReturn(): void {
  void telemetry
    .interaction({ action: 'next_day_return' })
    .catch(ignoreTelemetryFailure);
}

export function endPlayJourney(score: number, ranked: boolean): void {
  void telemetry
    .endJourney({ complete: true, game: { win: ranked, score } })
    .catch(ignoreTelemetryFailure);
}

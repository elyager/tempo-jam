import { GameObjects, Scene } from 'phaser';
import { showLoginPrompt, showToast } from '@devvit/web/client';
import {
  DEMO_CHALLENGES,
  GENRES,
  getDemoChallenge,
} from '../../shared/rhythm';
import { appState, createDemoSession } from '../state';
import {
  COLORS,
  FONT_DISPLAY,
  FONT_MONO,
  FONT_UI,
  TEXT_RESOLUTION,
  colorHex,
  createArcadeButton,
  createSectionLabel,
  createStageBackground,
  drawChamferedRect,
  prefersReducedMotion,
} from '../theme';

export class GameOver extends Scene {
  private layout: GameObjects.Container | null = null;
  private sharePreview: string | null = null;
  private scoreShared = false;
  private actionBusy = false;

  constructor() {
    super('GameOver');
  }

  create(): void {
    this.game.loop.setFPSLimit(30);
    this.sharePreview = null;
    this.scoreShared = false;
    this.actionBusy = false;
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
    });
  }

  private gradeForAccuracy(accuracy: number): string {
    if (accuracy >= 95) return 'S';
    if (accuracy >= 85) return 'A';
    if (accuracy >= 70) return 'B';
    if (accuracy >= 55) return 'C';
    return 'D';
  }

  private render(): void {
    this.layout?.destroy(true);
    const { width, height } = this.scale;
    const compact = width < 720 || height < 650;
    const results = appState.results;
    const result = results?.result;
    const isDemo = results?.mode === 'demo';
    const demoIndex = results?.demoIndex ?? 0;
    const demoChallenge = getDemoChallenge(demoIndex);
    const accent = results ? GENRES[results.genre].accentColor : COLORS.magenta;
    this.cameras.resize(width, height);
    this.layout = this.add.container(0, 0);
    this.layout.add(createStageBackground(this, width, height, accent));

    const eyebrow = this.add
      .text(
        width / 2,
        compact ? 34 : 48,
        isDemo
          ? `DEMO TOUR ${demoIndex + 1}/${DEMO_CHALLENGES.length} // ${demoChallenge.name.toUpperCase()}`
          : `${results?.mode === 'practice' ? 'PRACTICE' : 'DAILY RHYTHM'} // COMPLETE`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(accent),
          letterSpacing: 2,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);
    const title = this.add
      .text(width / 2, compact ? 78 : 106, 'RESULTS', {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '54px' : '74px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const panelWidth = Math.min(width - 34, compact ? 540 : 660);
    const panelHeight = compact ? Math.min(310, height * 0.5) : 360;
    const panelY = compact ? height * 0.46 : height * 0.49;
    const panel = this.add.graphics().setPosition(width / 2, panelY);
    drawChamferedRect(
      panel,
      panelWidth,
      panelHeight,
      COLORS.surface,
      accent,
      0.96,
      18
    );

    const grade = this.add
      .text(
        width / 2 - panelWidth * 0.29,
        panelY - 15,
        this.gradeForAccuracy(result?.accuracy ?? 0),
        {
          fontFamily: FONT_DISPLAY,
          fontSize: compact ? '110px' : '148px',
          fontStyle: '600',
          color: colorHex(COLORS.highlight),
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);
    const gradeLabel = this.add
      .text(grade.x, panelY + panelHeight * 0.3, 'GROOVE RANK', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '9px' : '11px',
        color: colorHex(COLORS.muted),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const statsLeft = width / 2 - panelWidth * 0.02;
    const section = createSectionLabel(
      this,
      statsLeft,
      panelY - panelHeight * 0.34,
      'SESSION SCORE',
      accent
    );
    const score = this.add
      .text(
        statsLeft,
        panelY - panelHeight * 0.18,
        (result?.score ?? 0).toString().padStart(6, '0'),
        {
          fontFamily: FONT_DISPLAY,
          fontSize: compact ? '42px' : '56px',
          fontStyle: '600',
          color: colorHex(COLORS.text),
          letterSpacing: 2,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);
    const rank = results?.submission?.playerRank ?? appState.bootstrap?.playerRank;
    const percentile =
      results?.submission?.percentile ?? appState.bootstrap?.percentile;
    const streak = results?.submission?.streak ?? appState.bootstrap?.streak;
    const stats = this.add
      .text(
        statsLeft,
        panelY + panelHeight * 0.07,
        `ACCURACY      ${result?.accuracy ?? 0}%\nMAX COMBO      ${result?.maxCombo ?? 0}\nDAILY RANK     ${rank ? `#${rank}` : '—'}${percentile === null || percentile === undefined ? '' : ` // TOP ${percentile}%`}\nSTREAK         ${streak?.current ?? 0} DAYS`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(COLORS.text),
          lineSpacing: compact ? 9 : 12,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    const rival = results?.submission?.rival ?? appState.bootstrap?.rival;
    const nearbyEntries =
      results?.submission?.nearbyLeaderboard ??
      appState.bootstrap?.nearbyLeaderboard ??
      [];
    const nearby = this.add
      .text(
        statsLeft,
        panelY + panelHeight * 0.27,
        nearbyEntries.length > 0
          ? `NEARBY // ${nearbyEntries
              .slice(0, 3)
              .map((entry) =>
                entry.isCurrentUser
                  ? `#${entry.rank} YOU`
                  : `#${entry.rank} u/${entry.username}`
              )
              .join('  •  ')}`
          : '',
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '7px' : '9px',
          color: colorHex(COLORS.cyan),
          wordWrap: { width: panelWidth * 0.53 },
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);
    const statusText = this.sharePreview
      ? `COMMENT PREVIEW // THIS WILL POST AS u/${appState.bootstrap?.username ?? 'you'}: ${this.sharePreview}`
      : this.scoreShared
        ? 'SCORE COMMENT POSTED // SHARING REMAINS OPTIONAL'
        : results?.submissionError
          ? results.submissionError
          : results?.submission?.accepted
            ? `ENTERED AT #${results.submission.enteredAtRank ?? '—'}${rival ? ` // ${rival.gap.toLocaleString()} TO PASS u/${rival.username}` : ' // YOU SET THE PACE'}`
            : results?.submission?.alreadyRanked ||
                (results?.mode === 'daily' && appState.startRun?.hasRanked)
              ? 'RANK LOCKED // THIS REPLAY WAS PRACTICE'
          : isDemo
            ? `${GENRES[demoChallenge.genre].name.toUpperCase()} // TIER ${demoChallenge.tier} // UNRANKED`
            : results?.mode === 'practice'
              ? 'NO-FAIL PRACTICE COMPLETE'
              : 'SCORE SAVED LOCALLY';
    const status = this.add
      .text(statsLeft, panelY + panelHeight * 0.37, statusText.toUpperCase(), {
        fontFamily: FONT_UI,
        fontSize: compact ? '10px' : '12px',
        fontStyle: '600',
        color: colorHex(
          results?.submissionError ? COLORS.danger : COLORS.highlight
        ),
        wordWrap: { width: panelWidth * 0.53 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);

    const buttonY = Math.min(height - 126, panelY + panelHeight / 2 + 42);
    const buttonWidth = Math.min(210, (width - 52) / 2);
    const primaryLabel = appState.canRetryDailySubmission()
      ? 'Retry Submit'
      : results?.mode === 'daily' && appState.bootstrap?.hasRanked
        ? 'Practice Today'
        : 'Play Again';

    this.layout.add([
      eyebrow,
      title,
      panel,
      grade,
      gradeLabel,
      section,
      score,
      stats,
      nearby,
      status,
    ]);

    if (isDemo) {
      this.addDemoControls(
        width,
        height,
        compact,
        buttonY,
        buttonWidth,
        demoIndex
      );
    } else {
      const primary = createArcadeButton(
        this,
        width / 2 - buttonWidth * 0.54,
        buttonY,
        primaryLabel,
        () => {
          if (appState.canRetryDailySubmission()) {
            void this.retrySubmission();
            return;
          }
          this.scene.start('Game', appState.currentSession ?? undefined);
        },
        { width: buttonWidth, height: compact ? 44 : 50, fontSize: 13 }
      );
      const menu = createArcadeButton(
        this,
        width / 2 + buttonWidth * 0.54,
        buttonY,
        'Main Menu',
        () => this.scene.start('MainMenu'),
        {
          width: buttonWidth,
          height: compact ? 44 : 50,
          fontSize: 13,
          accent: COLORS.magenta,
          secondary: true,
        }
      );

      this.layout.add([primary, menu]);

      if (results?.mode === 'daily') {
        const socialY = buttonY + (compact ? 48 : 56);
        const comment = createArcadeButton(
          this,
          width / 2 - buttonWidth * 0.54,
          socialY,
          this.sharePreview
            ? `Post as u/${appState.bootstrap?.username ?? 'you'}`
            : 'Comment My Score',
          () => void this.handleScoreComment(),
          {
            width: buttonWidth,
            height: compact ? 40 : 44,
            fontSize: compact ? 10 : 12,
            accent: COLORS.highlight,
            secondary: !this.sharePreview,
          }
        );
        const join = createArcadeButton(
          this,
          width / 2 + buttonWidth * 0.54,
          socialY,
          appState.bootstrap?.joined
            ? 'Community Joined ✓'
            : `Join r/${appState.bootstrap?.subredditName ?? 'tempo_jam'}`,
          () => void this.handleJoin(),
          {
            width: buttonWidth,
            height: compact ? 40 : 44,
            fontSize: compact ? 10 : 12,
            accent: COLORS.cyan,
            secondary: true,
          }
        );
        if (
          this.actionBusy ||
          this.scoreShared ||
          (!appState.bootstrap?.hasRanked &&
            Boolean(appState.bootstrap?.username))
        ) {
          comment.disableInteractive().setAlpha(0.45);
        }
        if (this.actionBusy || appState.bootstrap?.joined) {
          join.disableInteractive().setAlpha(0.45);
        }
        this.layout.add([comment, join]);
      }
    }

    if (!prefersReducedMotion()) {
      this.tweens.add({
        targets: grade,
        scale: { from: 1.16, to: 1 },
        alpha: { from: 0, to: 1 },
        duration: 560,
        ease: 'Back.Out',
      });
    }
  }

  private addDemoControls(
    width: number,
    height: number,
    compact: boolean,
    buttonY: number,
    buttonWidth: number,
    demoIndex: number
  ): void {
    if (!this.layout) return;
    const previous = createArcadeButton(
      this,
      width / 2 - buttonWidth * 0.54,
      buttonY,
      'Previous',
      () => {
        if (demoIndex > 0) {
          this.scene.start('Game', createDemoSession(demoIndex - 1));
        }
      },
      {
        width: buttonWidth,
        height: compact ? 42 : 46,
        fontSize: 12,
        accent: COLORS.cyan,
        secondary: true,
      }
    );
    if (demoIndex === 0) {
      previous.disableInteractive().setAlpha(0.38);
    }
    const isLast = demoIndex >= DEMO_CHALLENGES.length - 1;
    const next = createArcadeButton(
      this,
      width / 2 + buttonWidth * 0.54,
      buttonY,
      isLast ? 'Finish Tour' : 'Next Challenge',
      () => {
        if (isLast) this.scene.start('MainMenu');
        else this.scene.start('Game', createDemoSession(demoIndex + 1));
      },
      {
        width: buttonWidth,
        height: compact ? 42 : 46,
        fontSize: 12,
        accent: COLORS.highlight,
      }
    );
    const secondRowY = Math.min(height - 28, buttonY + (compact ? 48 : 54));
    const replay = createArcadeButton(
      this,
      width / 2 - buttonWidth * 0.54,
      secondRowY,
      'Replay',
      () => this.scene.start('Game', createDemoSession(demoIndex)),
      {
        width: buttonWidth,
        height: compact ? 38 : 42,
        fontSize: 11,
        accent: COLORS.magenta,
        secondary: true,
      }
    );
    const exit = createArcadeButton(
      this,
      width / 2 + buttonWidth * 0.54,
      secondRowY,
      'Exit Tour',
      () => this.scene.start('MainMenu'),
      {
        width: buttonWidth,
        height: compact ? 38 : 42,
        fontSize: 11,
        accent: COLORS.magenta,
        secondary: true,
      }
    );
    this.layout.add([previous, next, replay, exit]);
  }

  private async retrySubmission(): Promise<void> {
    await appState.retryDailySubmission();
    this.render();
  }

  private async handleScoreComment(): Promise<void> {
    if (!appState.bootstrap?.username) {
      showLoginPrompt();
      return;
    }
    this.actionBusy = true;
    try {
      if (!this.sharePreview) {
        this.sharePreview = await appState.getScoreCommentPreview();
      } else {
        const message = await appState.shareScoreComment();
        this.sharePreview = null;
        this.scoreShared = true;
        showToast(message);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Score sharing failed.');
    } finally {
      this.actionBusy = false;
      this.render();
    }
  }

  private async handleJoin(): Promise<void> {
    if (!appState.bootstrap?.username) {
      showLoginPrompt();
      return;
    }
    this.actionBusy = true;
    try {
      showToast(await appState.joinCommunity());
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not join.');
    } finally {
      this.actionBusy = false;
      this.render();
    }
  }
}

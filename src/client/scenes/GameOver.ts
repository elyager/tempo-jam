import { GameObjects, Scene } from 'phaser';
import { showLoginPrompt, showToast } from '@devvit/web/client';
import {
  DEMO_CHALLENGES,
  GENRES,
  getDemoChallenge,
} from '../../shared/rhythm';
import { RhythmAudio } from '../audio/RhythmAudio';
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
  formatUtcCountdown,
  gradeColor,
  gradeForAccuracy,
  prefersReducedMotion,
} from '../theme';

export class GameOver extends Scene {
  private layout: GameObjects.Container | null = null;
  private audio: RhythmAudio | null = null;
  private sharePreview: string | null = null;
  private scoreShared = false;
  private actionBusy = false;
  private hasPlayedReveal = false;

  constructor() {
    super('GameOver');
  }

  create(): void {
    this.game.loop.setFPSLimit(30);
    this.audio = new RhythmAudio(this, appState.settings.soundEnabled);
    this.sharePreview = null;
    this.scoreShared = false;
    this.actionBusy = false;
    this.hasPlayedReveal = false;
    this.createSparkTexture();
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
      this.audio?.cancelScheduled();
    });
  }

  private createSparkTexture(): void {
    if (this.textures.exists('tempo-spark')) return;
    const graphics = this.make.graphics({ x: 0, y: 0 });
    graphics.fillStyle(COLORS.white, 1);
    graphics.fillCircle(5, 5, 5);
    graphics.generateTexture('tempo-spark', 10, 10);
    graphics.destroy();
  }

  private render(): void {
    this.layout?.destroy(true);
    const { width, height } = this.scale;
    const compact = width < 700 || height < 660;
    const results = appState.results;
    const result = results?.result;
    const isDemo = results?.mode === 'demo';
    const isGhost = results?.mode === 'ghost';
    const isCustom = results?.mode === 'custom';
    const isRankedCustom = isCustom && results?.customRanked === true;
    const ghost = results?.ghost;
    const demoIndex = results?.demoIndex ?? 0;
    const demoChallenge = getDemoChallenge(demoIndex);
    const accent = results ? GENRES[results.genre].accentColor : COLORS.magenta;
    const gradeRank = gradeForAccuracy(
      result?.accuracy ?? 0,
      results?.perfectPhrases ?? 0
    );
    const rankColor = gradeColor(gradeRank);

    this.cameras.resize(width, height);
    this.layout = this.add.container(0, 0);
    this.layout.add(createStageBackground(this, width, height, accent));

    const eyebrow = this.add
      .text(
        width / 2,
        compact ? 26 : 36,
        isDemo
          ? `WORLD TOUR ${demoIndex + 1}/${DEMO_CHALLENGES.length} // ${demoChallenge.name.toUpperCase()}`
          : isGhost && ghost
            ? `GHOST RACE // VS u/${ghost.username.toUpperCase()}`
            : isCustom && results?.customGroove
              ? `${isRankedCustom ? 'COMMUNITY CHALLENGE' : 'CUSTOM GROOVE'} // ${results.customGroove.title.toUpperCase()}`
              : `${results?.mode === 'practice' ? 'PRACTICE STUDIO' : 'DAILY JAM'} // ${results ? GENRES[results.genre].name.toUpperCase() : 'COMPLETE'}`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(accent),
          letterSpacing: 1.8,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);

    const title = this.add
      .text(width / 2, compact ? 64 : 84, 'RESULTS', {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '48px' : '66px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    // Main results card
    const panelWidth = Math.min(width - 28, compact ? 580 : 720);
    const panelHeight = compact ? Math.min(324, height * 0.51) : 374;
    const panelY = compact ? height * 0.44 : height * 0.46;
    const panelTop = panelY - panelHeight / 2;
    const panel = this.add.graphics().setPosition(width / 2, panelY);
    drawChamferedRect(
      panel,
      panelWidth,
      panelHeight,
      COLORS.surface,
      accent,
      0.96,
      18,
      1.8,
      0.86
    );
    panel.fillStyle(rankColor, 1);
    panel.fillRect(-panelWidth / 2 + 18, -panelHeight / 2, panelWidth * 0.36, 3.5);

    // Left column: Grade Emblem
    const gradeX = width / 2 - panelWidth * 0.29;
    const gradeY = panelY - (compact ? 18 : 22);
    const gradeRing = this.add
      .circle(gradeX, gradeY, compact ? 54 : 70, rankColor, 0.1)
      .setStrokeStyle(3, rankColor, 0.85);
    const gradeText = this.add
      .text(gradeX, gradeY + 4, gradeRank, {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '86px' : '118px',
        fontStyle: '600',
        color: colorHex(rankColor),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const gradeLabel = this.add
      .text(gradeX, gradeY + (compact ? 70 : 90), 'GROOVE GRADE', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '8px' : '10px',
        color: colorHex(COLORS.muted),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    if (results?.isNewPersonalBest) {
      const pbBadge = this.add
        .text(gradeX, gradeY + (compact ? 90 : 112), '★ NEW PERSONAL BEST', {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(COLORS.highlight),
          letterSpacing: 1,
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0.5);
      this.layout.add(pbBadge);
    }

    // Right column: Score + Breakdown + Competition
    const statsLeft = width / 2 - panelWidth * 0.04;
    const section = createSectionLabel(
      this,
      statsLeft,
      panelTop + 26,
      'SESSION SCORE',
      accent
    );

    const finalScore = result?.score ?? 0;
    const scoreText = this.add
      .text(
        statsLeft,
        panelTop + (compact ? 64 : 72),
        (this.hasPlayedReveal || prefersReducedMotion()
          ? finalScore
          : 0
        )
          .toString()
          .padStart(6, '0'),
        {
          fontFamily: FONT_DISPLAY,
          fontSize: compact ? '44px' : '58px',
          fontStyle: '600',
          color: colorHex(COLORS.text),
          letterSpacing: 2,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    // Hit breakdown chips line
    const breakdown = this.add
      .text(
        statsLeft,
        panelTop + (compact ? 102 : 114),
        `PERFECT ${result?.perfect ?? 0}   •   GOOD ${result?.good ?? 0}   •   MISS ${result?.miss ?? 0}`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(COLORS.success),
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    const rank = results?.submission?.playerRank ?? appState.bootstrap?.playerRank;
    const percentile =
      results?.submission?.percentile ?? appState.bootstrap?.percentile;
    const streak = results?.submission?.streak ?? appState.bootstrap?.streak;
    const weekly = results?.submission?.weekly ?? appState.bootstrap?.weekly;
    const weeklyText =
      weekly && weekly.playerRank
        ? `   •   WEEKLY #${weekly.playerRank}`
        : '';

    const stats = this.add
      .text(
        statsLeft,
        panelTop + (compact ? 156 : 178),
        `ACCURACY    ${result?.accuracy ?? 0}%   •   PHRASES ${result?.phrasesCleared ?? 0}\nMAX COMBO   ${result?.maxCombo ?? 0}×   •   STREAK ${streak?.current ?? 0}D\nDAILY RANK  ${rank ? `#${rank}` : '—'}${percentile === null || percentile === undefined ? '' : ` (TOP ${percentile}%)`}${weeklyText}`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(COLORS.text),
          lineSpacing: compact ? 7 : 10,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    const rival = results?.submission?.rival ?? appState.bootstrap?.rival;
    const nearbyEntries =
      results?.submission?.nearbyLeaderboard ??
      appState.bootstrap?.nearbyLeaderboard ??
      [];

    const ghostDelta = ghost ? finalScore - ghost.score : 0;
    const nearby = this.add
      .text(
        statsLeft,
        panelTop + (compact ? 216 : 246),
        isGhost && ghost
          ? `YOU ${finalScore.toLocaleString()} (${result?.accuracy ?? 0}%)  •  GHOST ${ghost.score.toLocaleString()} (${ghost.accuracy}%)`
          : nearbyEntries.length > 0
            ? `NEARBY // ${nearbyEntries
                .slice(0, 3)
                .map((entry) =>
                  entry.isCurrentUser
                    ? `#${entry.rank} YOU`
                    : `#${entry.rank} u/${entry.username}`
                )
                .join('  •  ')}`
            : `NEXT DAILY JAM IN ${formatUtcCountdown()} UTC`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '9px',
          color: colorHex(COLORS.cyan),
          wordWrap: { width: panelWidth * 0.52 },
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    const goalBanner =
      results && results.newlyCompletedGoals.length > 0
        ? `✓ GOAL COMPLETE: ${results.newlyCompletedGoals.join(' • ')}`
        : null;

    const statusText = this.sharePreview
      ? `PREVIEW (POSTS AS u/${appState.bootstrap?.username ?? 'you'}): ${this.sharePreview}`
      : this.scoreShared
        ? 'SCORE COMMENT POSTED // SHARING REMAINS OPTIONAL'
        : results?.submissionError
          ? results.submissionError
          : isGhost && ghost
            ? ghostDelta > 0
              ? `VICTORY! +${ghostDelta.toLocaleString()} PTS OVER u/${ghost.username}`
              : ghostDelta === 0
                ? `DEAD HEAT! TIED WITH u/${ghost.username}`
                : `GHOST WON BY ${Math.abs(ghostDelta).toLocaleString()} PTS`
            : goalBanner
              ? goalBanner
              : results?.submission?.accepted
                ? `RANKED #${results.submission.enteredAtRank ?? '—'}${rival ? ` // ${rival.gap.toLocaleString()} PTS TO PASS u/${rival.username}` : ' // YOU SET THE PACE!'}`
                : results?.submission?.alreadyRanked ||
                    (results?.mode === 'daily' && appState.startRun?.hasRanked)
                  ? 'DAILY RANK LOCKED // REPLAYS BUILD MASTERY'
                  : isDemo
                    ? `${GENRES[demoChallenge.genre].name.toUpperCase()} // TIER ${demoChallenge.tier} // UNRANKED`
                    : isCustom
                      ? isRankedCustom
                        ? 'COMMUNITY CHALLENGE COMPLETE'
                        : 'CUSTOM PLAYTEST COMPLETE'
                      : 'NO-FAIL PRACTICE COMPLETE';

    const status = this.add
      .text(statsLeft, panelTop + panelHeight - (compact ? 30 : 34), statusText.toUpperCase(), {
        fontFamily: FONT_UI,
        fontSize: compact ? '10px' : '11px',
        fontStyle: '600',
        color: colorHex(
          results?.submissionError
            ? COLORS.danger
            : goalBanner
              ? COLORS.success
              : COLORS.highlight
        ),
        wordWrap: { width: panelWidth * 0.52 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);

    this.layout.add([
      eyebrow,
      title,
      panel,
      gradeRing,
      gradeText,
      gradeLabel,
      section,
      scoreText,
      breakdown,
      stats,
      nearby,
      status,
    ]);

    // Buttons
    const buttonY = Math.min(height - 108, panelY + panelHeight / 2 + 40);
    const buttonWidth = Math.min(230, (width - 48) / 2);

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
      const primaryLabel = appState.canRetryDailySubmission()
        ? 'Retry Submit'
        : isGhost
          ? 'Rematch Ghost'
          : (results?.mode === 'daily' || isRankedCustom) &&
              appState.bootstrap?.hasRanked
            ? isRankedCustom
              ? 'Replay Challenge'
              : 'Replay Daily'
            : 'Play Again';

      const primary = createArcadeButton(
        this,
        width / 2 - buttonWidth * 0.53,
        buttonY,
        primaryLabel,
        () => {
          this.audio?.playUiClick(740);
          if (appState.canRetryDailySubmission()) {
            void this.retrySubmission();
            return;
          }
          this.scene.start('Game', appState.currentSession ?? undefined);
        },
        {
          width: buttonWidth,
          height: compact ? 46 : 50,
          fontSize: compact ? 13 : 14,
          accent: COLORS.cyan,
        }
      );

      const menu = createArcadeButton(
        this,
        width / 2 + buttonWidth * 0.53,
        buttonY,
        'Main Menu',
        () => {
          this.audio?.playUiClick(560);
          this.scene.start('MainMenu');
        },
        {
          width: buttonWidth,
          height: compact ? 46 : 50,
          fontSize: compact ? 13 : 14,
          accent: COLORS.magenta,
          secondary: true,
        }
      );

      this.layout.add([primary, menu]);

      if (results?.mode === 'daily' || isRankedCustom) {
        const socialY = Math.min(height - 34, buttonY + (compact ? 50 : 56));
        const commentDisabled =
          this.actionBusy ||
          this.scoreShared ||
          (!appState.bootstrap?.hasRanked &&
            Boolean(appState.bootstrap?.username));
        const joinDisabled = this.actionBusy || Boolean(appState.bootstrap?.joined);

        const comment = createArcadeButton(
          this,
          width / 2 - buttonWidth * 0.53,
          socialY,
          this.sharePreview
            ? `Post as u/${appState.bootstrap?.username ?? 'you'}`
            : 'Comment My Score',
          () => void this.handleScoreComment(),
          {
            width: buttonWidth,
            height: compact ? 44 : 44,
            fontSize: compact ? 10 : 12,
            accent: COLORS.highlight,
            secondary: !this.sharePreview,
            disabled: commentDisabled,
          }
        );

        const join = createArcadeButton(
          this,
          width / 2 + buttonWidth * 0.53,
          socialY,
          appState.bootstrap?.joined
            ? 'Community Joined ✓'
            : `Join r/${appState.bootstrap?.subredditName ?? 'tempo_jam'}`,
          () => void this.handleJoin(),
          {
            width: buttonWidth,
            height: compact ? 44 : 44,
            fontSize: compact ? 10 : 12,
            accent: COLORS.cyan,
            secondary: true,
            disabled: joinDisabled,
          }
        );

        this.layout.add([comment, join]);
      }
    }

    // One-time reveal animation + celebration
    if (!this.hasPlayedReveal) {
      this.hasPlayedReveal = true;
      this.audio?.playResultFanfare(gradeRank);

      if (!prefersReducedMotion()) {
        this.tweens.add({
          targets: [gradeText, gradeRing],
          scale: { from: 1.35, to: 1 },
          alpha: { from: 0, to: 1 },
          duration: 520,
          ease: 'Back.Out',
        });

        // Score roll-up animation
        if (finalScore > 0) {
          const counter = { value: 0 };
          this.tweens.add({
            targets: counter,
            value: finalScore,
            duration: 600,
            ease: 'Cubic.Out',
            onUpdate: () => {
              if (scoreText.active) {
                scoreText.setText(
                  Math.round(counter.value).toString().padStart(6, '0')
                );
              }
            },
          });
        }

        // Celebratory burst for A / S / S+ or Personal Best
        if (
          gradeRank === 'S+' ||
          gradeRank === 'S' ||
          gradeRank === 'A' ||
          results?.isNewPersonalBest
        ) {
          const burst = this.add.particles(gradeX, gradeY, 'tempo-spark', {
            frequency: -1,
            lifespan: { min: 450, max: 900 },
            speed: { min: 90, max: 240 },
            angle: { min: 0, max: 360 },
            gravityY: 180,
            scale: { start: 1.3, end: 0 },
            tint: [COLORS.cyan, COLORS.magenta, COLORS.highlight, COLORS.success],
            maxParticles: 48,
          });
          burst.explode(34, 0, 0);
          this.layout.add(burst);
        }
      }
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
      width / 2 - buttonWidth * 0.53,
      buttonY,
      '← Previous',
      () => {
        if (demoIndex > 0) {
          this.scene.start('Game', createDemoSession(demoIndex - 1));
        }
      },
      {
        width: buttonWidth,
        height: compact ? 44 : 46,
        fontSize: 12,
        accent: COLORS.cyan,
        secondary: true,
        disabled: demoIndex === 0,
      }
    );

    const isLast = demoIndex >= DEMO_CHALLENGES.length - 1;
    const next = createArcadeButton(
      this,
      width / 2 + buttonWidth * 0.53,
      buttonY,
      isLast ? 'Finish Tour' : 'Next Groove →',
      () => {
        if (isLast) this.scene.start('MainMenu');
        else this.scene.start('Game', createDemoSession(demoIndex + 1));
      },
      {
        width: buttonWidth,
        height: compact ? 44 : 46,
        fontSize: 12,
        accent: COLORS.highlight,
      }
    );

    const secondRowY = Math.min(height - 30, buttonY + (compact ? 48 : 54));
    const replay = createArcadeButton(
      this,
      width / 2 - buttonWidth * 0.53,
      secondRowY,
      'Replay',
      () => this.scene.start('Game', createDemoSession(demoIndex)),
      {
        width: buttonWidth,
        height: 44,
        fontSize: 11,
        accent: COLORS.magenta,
        secondary: true,
      }
    );
    const exit = createArcadeButton(
      this,
      width / 2 + buttonWidth * 0.53,
      secondRowY,
      'Main Menu',
      () => this.scene.start('MainMenu'),
      {
        width: buttonWidth,
        height: 44,
        fontSize: 11,
        accent: COLORS.muted,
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

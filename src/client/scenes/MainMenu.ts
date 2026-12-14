import { GameObjects, Geom, Scene, Tweens } from 'phaser';
import {
  navigateTo,
  showForm,
  showLoginPrompt,
  showToast,
} from '@devvit/web/client';
import type {
  CustomGrooveSpec,
  DifficultyTier,
  GenreId,
  Subdivision,
} from '../../shared/api';
import {
  CUSTOM_CHALLENGE_PHRASES,
  CUSTOM_GROOVE_MAX_BPM,
  CUSTOM_GROOVE_MIN_BPM,
  createDefaultCustomGroove,
  customGrooveToPattern,
  decodeCustomGrooveCode,
  encodeCustomGrooveCode,
  resizeGroovePattern,
  stepHasVoice,
  togglePatternStep,
  validateCustomGroove,
} from '../../shared/customGroove';
import {
  DEMO_CHALLENGES,
  GENRE_ORDER,
  GENRES,
  getDailyConfig,
  mascotFrameNeedsCrop,
  phraseDurationMs,
} from '../../shared/rhythm';
import { CalibrationOverlay } from '../CalibrationOverlay';
import { RhythmAudio } from '../audio/RhythmAudio';
import { formatOffsetMs } from '../audioCalibration';
import { appState, createDemoSession, type SessionOptions } from '../state';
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
  drawDifficultyDiamonds,
  formatUtcCountdown,
  gradeColor,
  prefersReducedMotion,
} from '../theme';

const TIER_NAMES: Record<DifficultyTier, string> = {
  1: 'QUARTERS',
  2: 'EIGHTHS',
  3: 'TRIPLETS',
  4: '16THS',
};

const TEMPO_PRESETS = [0.75, 0.85, 1.0, 1.15];
const SUBDIVISION_OPTIONS: Subdivision[] = [1, 2, 3, 4];

export class MainMenu extends Scene {
  private layout: GameObjects.Container | null = null;
  private audio: RhythmAudio | null = null;
  private loading = true;
  private actionBusy = false;
  private deleteConfirmation = false;
  private viewMode: 'home' | 'practice' | 'creator' = 'home';
  private leaderboardTab: 'daily' | 'weekly' = 'daily';
  private selectedGenre: GenreId = 'reggae';
  private selectedTier: DifficultyTier = 1;
  private selectedTempo = 1;
  private customDraft: CustomGrooveSpec = createDefaultCustomGroove('bossa');
  private previewPlayhead: GameObjects.Rectangle | null = null;
  private previewTween: Tweens.Tween | null = null;
  private calibrationOverlay: CalibrationOverlay | null = null;

  constructor() {
    super('MainMenu');
  }

  create(): void {
    this.game.loop.setFPSLimit(30);
    this.audio = new RhythmAudio(this, appState.settings.soundEnabled);
    this.selectedGenre = appState.settings.practiceGenre;
    this.selectedTier = appState.settings.practiceTier;
    this.selectedTempo = appState.settings.practiceTempo;
    this.customDraft = { ...appState.settings.customDraft };
    this.viewMode = 'home';
    this.deleteConfirmation = false;
    this.loading = appState.bootstrap === null;

    if (!prefersReducedMotion()) {
      this.cameras.main.fadeIn(160, 7, 8, 18);
    }

    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
      this.calibrationOverlay?.destroy();
      this.calibrationOverlay = null;
      this.stopPreview();
    });
    void this.loadDaily();
  }

  private async loadDaily(): Promise<void> {
    await appState.loadBootstrap();
    this.loading = false;
    if (this.scene.isActive()) this.render();
  }

  private startSession(options: SessionOptions): void {
    this.audio?.playUiClick(740);
    const nextScene = appState.settings.tutorialComplete ? 'Game' : 'Tutorial';
    this.scene.start(nextScene, options);
  }

  private openTutorial(): void {
    this.audio?.playUiClick(620);
    const daily = appState.bootstrap?.daily ?? getDailyConfig();
    this.scene.start('Tutorial', {
      mode: 'daily',
      genre: daily.genre,
      tier: 1,
      tempoScale: 1,
    });
  }

  private toggleSound(): void {
    const enabled = appState.toggleSound();
    this.audio?.setEnabled(enabled);
    if (enabled) this.audio?.playUiClick(680);
    this.render();
  }

  private contactSupport(): void {
    navigateTo(
      'https://www.reddit.com/message/compose?to=/r/tempo_jam&subject=TempoJam%20support'
    );
  }

  private async handleDeleteMyData(): Promise<void> {
    if (!appState.bootstrap?.username) {
      showLoginPrompt();
      return;
    }
    if (!this.deleteConfirmation) {
      this.deleteConfirmation = true;
      showToast('Tap CONFIRM DELETE DATA to permanently remove your player data.');
      this.render();
      return;
    }

    this.actionBusy = true;
    this.render();
    try {
      const message = await appState.deleteMyData();
      this.deleteConfirmation = false;
      showToast(message);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Data deletion failed.');
    } finally {
      this.actionBusy = false;
      this.render();
    }
  }

  private async startGhostRace(preferredUsername?: string): Promise<void> {
    if (this.loading || this.actionBusy) return;
    this.actionBusy = true;
    try {
      let targetUsername = preferredUsername;
      if (targetUsername === undefined) {
        const defaultTarget =
          appState.bootstrap?.rival?.username ??
          appState.bootstrap?.leaderboard.find(
            (entry) => entry.hasGhost && !entry.isCurrentUser
          )?.username ??
          '';
        const form = await showForm({
          title: 'Race a Ghost Run',
          description:
            'Enter a player username from this post, or leave blank to race your rival / #1.',
          fields: [
            {
              type: 'string',
              name: 'username',
              label: 'Opponent username (optional)',
              defaultValue: defaultTarget,
            },
          ],
          acceptLabel: 'Race Ghost',
        });
        if (form.action !== 'SUBMITTED') return;
        targetUsername = form.values.username ?? '';
      }

      const ghost = await appState.loadGhost(
        targetUsername.trim().length > 0 ? targetUsername.trim() : undefined
      );
      if (!ghost) {
        showToast('No validated ghost run found on this post yet.');
        return;
      }
      const daily = appState.bootstrap?.daily ?? getDailyConfig();
      this.startSession({
        mode: 'ghost',
        genre: daily.genre,
        tier: 1,
        tempoScale: 1,
        ghost,
      });
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Could not load ghost run.'
      );
    } finally {
      this.actionBusy = false;
    }
  }

  private stopPreview(): void {
    this.previewTween?.stop();
    this.previewTween = null;
    this.previewPlayhead?.setVisible(false);
    this.audio?.cancelScheduled();
  }

  private async copyGrooveText(code: string, label = 'Groove code'): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`${label} copied! Share it in any Reddit comment.`);
    } catch {
      await showForm({
        title: `${label}`,
        description: 'Copy this code to share your custom groove:',
        fields: [
          {
            type: 'string',
            name: 'code',
            label: 'Groove code',
            defaultValue: code,
          },
        ],
        acceptLabel: 'Done',
      });
    }
  }

  private async editCustomTitle(): Promise<void> {
    const form = await showForm({
      title: 'Groove Title',
      fields: [
        {
          type: 'string',
          name: 'title',
          label: 'Title (2-40 characters)',
          defaultValue: this.customDraft.title,
          required: true,
        },
      ],
      acceptLabel: 'Save',
    });
    if (form.action !== 'SUBMITTED') return;
    const next = {
      ...this.customDraft,
      title: form.values.title.trim(),
    };
    const check = validateCustomGroove({
      ...next,
      pattern: /[lhb]/.test(next.pattern) ? next.pattern : `l${next.pattern.slice(1)}`,
    });
    if (!check.ok) {
      showToast(check.error);
      return;
    }
    this.customDraft = { ...this.customDraft, title: form.values.title.trim() };
    appState.setCustomDraft(this.customDraft);
    this.render();
  }

  private async importGrooveCode(): Promise<void> {
    const form = await showForm({
      title: 'Import Groove Code',
      description: 'Paste a TJC1- groove code shared in r/tempo_jam.',
      fields: [
        {
          type: 'string',
          name: 'code',
          label: 'Groove code',
          required: true,
        },
      ],
      acceptLabel: 'Load Groove',
    });
    if (form.action !== 'SUBMITTED') return;
    const decoded = decodeCustomGrooveCode(form.values.code);
    if (!decoded.ok) {
      showToast(decoded.error);
      return;
    }
    this.customDraft = decoded.value;
    appState.setCustomDraft(this.customDraft);
    showToast(`Loaded "${decoded.value.title}"!`);
    this.render();
  }

  private async publishCustomChallenge(): Promise<void> {
    if (this.actionBusy) return;
    if (!appState.bootstrap?.username) {
      showLoginPrompt();
      return;
    }
    const precheck = validateCustomGroove(this.customDraft);
    if (!precheck.ok) {
      showToast(precheck.error);
      return;
    }
    const form = await showForm({
      title: 'Post Community Challenge',
      description: `Publish "${this.customDraft.title}" as a playable challenge post in r/${appState.bootstrap.subredditName}.`,
      fields: [
        {
          type: 'string',
          name: 'title',
          label: 'Challenge title',
          defaultValue: this.customDraft.title,
          required: true,
        },
      ],
      acceptLabel: 'Post Challenge',
    });
    if (form.action !== 'SUBMITTED') return;

    const candidate: CustomGrooveSpec = {
      ...this.customDraft,
      title: form.values.title.trim(),
    };
    const validation = validateCustomGroove(candidate);
    if (!validation.ok) {
      showToast(validation.error);
      return;
    }

    this.actionBusy = true;
    this.render();
    try {
      this.customDraft = validation.value;
      appState.setCustomDraft(this.customDraft);
      const created = await appState.createCustomPost(validation.value);
      showToast('Community challenge posted!');
      navigateTo(created.url);
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : 'Could not publish community challenge.'
      );
    } finally {
      this.actionBusy = false;
      if (this.scene.isActive()) this.render();
    }
  }

  private openCalibrationWizard(): void {
    if (!this.audio) return;
    this.audio.playUiClick(680);
    this.calibrationOverlay?.destroy();
    this.calibrationOverlay = new CalibrationOverlay(this, this.audio, {
      onOffsetUpdated: () => {
        // Keep footer readout synced after closing
      },
      onClose: () => {
        this.calibrationOverlay = null;
        if (this.scene.isActive()) this.render();
      },
    });
  }

  private render(): void {
    this.stopPreview();
    this.calibrationOverlay?.destroy();
    this.calibrationOverlay = null;
    this.layout?.destroy(true);
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    this.layout = this.add.container(0, 0);

    if (this.viewMode === 'practice') {
      this.renderPracticeStudio(width, height);
    } else if (this.viewMode === 'creator') {
      this.renderGrooveCreator(width, height);
    } else {
      this.renderHome(width, height);
    }
  }

  private renderHome(width: number, height: number): void {
    if (!this.layout) return;
    const compact = width < 700 || height < 660;
    const custom =
      appState.bootstrap?.postKind === 'custom'
        ? appState.bootstrap.customChallenge
        : null;
    const daily = appState.bootstrap?.daily ?? getDailyConfig();
    const config = GENRES[custom?.genre ?? daily.genre];

    this.layout.add(
      createStageBackground(this, width, height, config.accentColor)
    );

    // Top utility bar
    const topY = compact ? 24 : 30;
    const soundLabel = appState.settings.soundEnabled ? '♪ SOUND ON' : '♪ MUTED';
    const soundBtn = this.createMiniChip(
      compact ? 64 : 82,
      topY,
      soundLabel,
      appState.settings.soundEnabled ? COLORS.cyan : COLORS.muted,
      () => this.toggleSound()
    );
    const howToBtn = this.createMiniChip(
      width - (compact ? 68 : 86),
      topY,
      '? HOW TO PLAY',
      COLORS.text,
      () => this.openTutorial()
    );

    const streakCount = appState.bootstrap?.streak.current ?? 0;
    const topCenterText =
      streakCount > 0
        ? `🔥 ${streakCount}-DAY STREAK  •  NEXT JAM ${formatUtcCountdown()}`
        : `DAILY RHYTHM  •  NEXT JAM ${formatUtcCountdown()}`;
    const topLabel = this.add
      .text(width / 2, topY, topCenterText, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '9px' : '11px',
        color: colorHex(streakCount > 0 ? COLORS.highlight : config.accentColor),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    // Logo
    const titleSize = compact ? Math.min(60, width * 0.13) : 82;
    const title = this.add
      .text(width / 2, compact ? 66 : 86, 'TEMPO JAM', {
        fontFamily: FONT_DISPLAY,
        fontSize: `${titleSize}px`,
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    title.setShadow(4, 0, colorHex(COLORS.magenta), 0, true, false);

    // Hero Daily Card
    const panelWidth = Math.min(width - 28, compact ? 580 : 760);
    const panelHeight = compact ? Math.min(286, height * 0.44) : 316;
    const panelY = compact ? height * 0.41 : height * 0.44;
    const panel = this.add.graphics().setPosition(width / 2, panelY);
    drawChamferedRect(
      panel,
      panelWidth,
      panelHeight,
      COLORS.surface,
      config.accentColor,
      0.95,
      18,
      1.8,
      0.85
    );
    // Accent top stripe
    panel.fillStyle(config.accentColor, 1);
    panel.fillRect(-panelWidth / 2 + 18, -panelHeight / 2, panelWidth * 0.4, 3.5);

    const contentLeft = width / 2 - panelWidth / 2 + (compact ? 20 : 32);
    const panelTop = panelY - panelHeight / 2;

    const section = createSectionLabel(
      this,
      contentLeft,
      panelTop + 26,
      custom
        ? `COMMUNITY CHALLENGE // u/${custom.creatorName.toUpperCase()}`
        : "TODAY'S GROOVE",
      config.accentColor
    );

    const genreText = this.add
      .text(
        contentLeft,
        panelTop + (compact ? 66 : 74),
        (custom ? custom.title : config.name).toUpperCase(),
        {
          fontFamily: FONT_DISPLAY,
          fontSize: custom
            ? compact
              ? '34px'
              : '44px'
            : compact
              ? '46px'
              : '62px',
          fontStyle: '600',
          color: colorHex(COLORS.text),
          letterSpacing: 2,
          wordWrap: { width: panelWidth * 0.52 },
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    const originText = this.add
      .text(
        contentLeft,
        panelTop + (compact ? 102 : 114),
        custom
          ? `${config.name.toUpperCase()}  •  ${custom.bpm} BPM  •  ${CUSTOM_CHALLENGE_PHRASES} PHRASES`
          : `${config.origin.toUpperCase()}  •  ${config.baseBpm} BPM`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(config.accentColor),
          letterSpacing: 1.1,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    const descText = this.add
      .text(
        contentLeft,
        panelTop + (compact ? 132 : 148),
        custom
          ? `Play u/${custom.creatorName}'s pattern on ${config.lowInstrument} & ${config.highInstrument}.`
          : config.description,
        {
          fontFamily: FONT_UI,
          fontSize: compact ? '12px' : '15px',
          color: colorHex(COLORS.text),
          wordWrap: { width: panelWidth * 0.52 },
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);

    // Competition status
    const socialSummary = appState.bootstrap
      ? appState.bootstrap.rival
        ? `#${appState.bootstrap.playerRank} // ${appState.bootstrap.rival.gap.toLocaleString()} PTS TO PASS u/${appState.bootstrap.rival.username}`
        : `${appState.bootstrap.participantCount} PLAYERS TODAY // ${appState.bootstrap.hasRanked ? `RANK #${appState.bootstrap.playerRank ?? '—'}` : 'FIRST RUN SETS YOUR RANK'}`
      : 'SYNCING DAILY LEADERBOARD…';

    const socialText = this.add
      .text(contentLeft, panelTop + (compact ? 174 : 194), socialSummary, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '8px' : '10px',
        color: colorHex(COLORS.highlight),
        wordWrap: { width: panelWidth * 0.54 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);

    // Daily Goals mini-checklist
    const goals = appState.getDailyGoals();
    const goalsLabel = goals
      .map((g) => `${g.done ? '✓' : '○'} ${g.label.toUpperCase()} (${g.progressText})`)
      .join('\n');
    const goalsText = this.add
      .text(contentLeft, panelTop + panelHeight - (compact ? 38 : 44), goalsLabel, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '8px' : '9px',
        color: colorHex(COLORS.muted),
        lineSpacing: 4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);

    // Right column: Mascot + Daily / Weekly Leaderboard
    const rightColX = width / 2 + panelWidth * 0.25;
    const dailyEntries = (appState.bootstrap?.leaderboard ?? []).slice(0, 5);
    const weekly = appState.bootstrap?.weekly;
    const weeklyEntries = (weekly?.leaderboard ?? []).slice(0, 5);
    const activeEntries =
      this.leaderboardTab === 'weekly' ? weeklyEntries : dailyEntries;
    const hasBoardContent = dailyEntries.length > 0 || weeklyEntries.length > 0;

    const mascotSize = hasBoardContent
      ? compact ? 96 : 122
      : compact ? 168 : 210;
    const mascotY = hasBoardContent
      ? panelTop + (compact ? 106 : 124)
      : panelY + panelHeight * 0.34;

    const mascotAura = this.add.circle(
      rightColX,
      mascotY - mascotSize * 0.44,
      mascotSize * 0.44,
      config.accentColor,
      0.13
    );
    const performer = this.add
      .sprite(rightColX, mascotY, 'crew', config.mascotFrame)
      .setOrigin(0.5, 1)
      .setDisplaySize(mascotSize, mascotSize);
    if (mascotFrameNeedsCrop(config.mascotFrame)) {
      performer.setCrop(0, 0, 480, 512);
    }

    this.layout.add([
      soundBtn,
      howToBtn,
      topLabel,
      title,
      panel,
      section,
      genreText,
      originText,
      descText,
      socialText,
      goalsText,
      mascotAura,
      performer,
    ]);

    if (hasBoardContent) {
      const boardLeft = width / 2 + panelWidth * 0.05;
      const tabY = mascotY + 14;
      const dailyTabText = this.add
        .text(boardLeft, tabY, 'TODAY', {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(
            this.leaderboardTab === 'daily' ? COLORS.magenta : COLORS.muted
          ),
          letterSpacing: 1.2,
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => {
          this.leaderboardTab = 'daily';
          this.render();
        });

      const weeklyTabText = this.add
        .text(
          boardLeft + (compact ? 54 : 68),
          tabY,
          `WEEK ${weekly?.weekKey ? weekly.weekKey.slice(5) : ''}`,
          {
            fontFamily: FONT_MONO,
            fontSize: compact ? '8px' : '10px',
            color: colorHex(
              this.leaderboardTab === 'weekly' ? COLORS.cyan : COLORS.muted
            ),
            letterSpacing: 1.2,
            resolution: TEXT_RESOLUTION,
          }
        )
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => {
          this.leaderboardTab = 'weekly';
          this.render();
        });

      this.layout.add([dailyTabText, weeklyTabText]);

      if (activeEntries.length > 0) {
        activeEntries.forEach((entry, idx) => {
          if (!this.layout) return;
          const rowY = tabY + (compact ? 18 : 22) + idx * (compact ? 14 : 18);
          const name = entry.isCurrentUser
            ? 'YOU'
            : `u/${entry.username.slice(0, 11)}`;
          const ghostTag =
            this.leaderboardTab === 'daily' && entry.hasGhost ? ' ⚔' : '';
          const rowText = this.add
            .text(
              boardLeft,
              rowY,
              `${entry.rank.toString().padStart(2, '0')}  ${name.padEnd(13, ' ')} ${entry.score.toLocaleString()}${ghostTag}`,
              {
                fontFamily: FONT_MONO,
                fontSize: compact ? '8px' : '10px',
                color: colorHex(
                  entry.isCurrentUser ? COLORS.highlight : COLORS.text
                ),
                resolution: TEXT_RESOLUTION,
              }
            )
            .setOrigin(0, 0.5);
          if (this.leaderboardTab === 'daily' && entry.hasGhost) {
            rowText
              .setInteractive({ useHandCursor: true })
              .on('pointerup', () => void this.startGhostRace(entry.username));
          }
          this.layout.add(rowText);
        });
      } else {
        const emptyBoard = this.add
          .text(boardLeft, tabY + 24, 'NO SCORES THIS WEEK YET', {
            fontFamily: FONT_MONO,
            fontSize: compact ? '8px' : '9px',
            color: colorHex(COLORS.muted),
            resolution: TEXT_RESOLUTION,
          })
          .setOrigin(0, 0.5);
        this.layout.add(emptyBoard);
      }

      if (this.leaderboardTab === 'weekly' && weekly && weekly.playerRank !== null) {
        const weeklySelf = this.add
          .text(
            boardLeft,
            panelTop + panelHeight - (compact ? 18 : 22),
            `YOUR WEEK: #${weekly.playerRank}/${weekly.participantCount} • ${weekly.playerScore.toLocaleString()} PTS`,
            {
              fontFamily: FONT_MONO,
              fontSize: compact ? '8px' : '9px',
              color: colorHex(COLORS.highlight),
              resolution: TEXT_RESOLUTION,
            }
          )
          .setOrigin(0, 0.5);
        this.layout.add(weeklySelf);
      }
    }

    // Action Buttons
    const buttonY = Math.min(height - 122, panelY + panelHeight / 2 + (compact ? 42 : 48));
    const buttonWidth = Math.min(270, (width - 48) / 2);
    const dailyButton = createArcadeButton(
      this,
      width / 2 - buttonWidth * 0.53,
      buttonY,
      this.loading
        ? 'Loading…'
        : custom
          ? appState.bootstrap?.hasRanked
            ? 'Replay Challenge'
            : 'Play Challenge'
          : appState.bootstrap?.hasRanked
            ? 'Replay Today'
            : 'Play Ranked Daily',
      () => {
        if (this.loading) return;
        if (custom) {
          this.startSession({
            mode: 'custom',
            genre: custom.genre,
            tier: 1,
            tempoScale: 1,
            customGroove: custom,
            customRanked: true,
          });
          return;
        }
        this.startSession({
          mode: 'daily',
          genre: daily.genre,
          tier: 1,
          tempoScale: 1,
        });
      },
      {
        width: buttonWidth,
        height: compact ? 48 : 54,
        fontSize: compact ? 13 : 15,
        accent: COLORS.cyan,
      }
    );

    const practiceButton = createArcadeButton(
      this,
      width / 2 + buttonWidth * 0.53,
      buttonY,
      'Practice Studio',
      () => {
        this.audio?.playUiClick(640);
        this.viewMode = 'practice';
        this.render();
      },
      {
        width: buttonWidth,
        height: compact ? 48 : 54,
        fontSize: compact ? 13 : 15,
        accent: COLORS.magenta,
        secondary: true,
      }
    );

    const secondRowY = Math.min(height - 66, buttonY + (compact ? 54 : 60));
    const triGap = compact ? 8 : 12;
    const triWidth = Math.min(182, (width - 36 - triGap * 2) / 3);
    const demoButton = createArcadeButton(
      this,
      width / 2 - (triWidth + triGap),
      secondRowY,
      `World Tour (${DEMO_CHALLENGES.length})`,
      () => this.startSession(createDemoSession(0)),
      {
        width: triWidth,
        height: compact ? 44 : 46,
        fontSize: compact ? 10 : 12,
        accent: COLORS.highlight,
        secondary: true,
      }
    );

    const ghostButton = createArcadeButton(
      this,
      width / 2,
      secondRowY,
      '⚔ Race Ghost',
      () => void this.startGhostRace(),
      {
        width: triWidth,
        height: compact ? 44 : 46,
        fontSize: compact ? 10 : 12,
        accent: COLORS.success,
        secondary: true,
      }
    );

    const creatorButton = createArcadeButton(
      this,
      width / 2 + (triWidth + triGap),
      secondRowY,
      '✎ Groove Creator',
      () => {
        this.audio?.playUiClick(680);
        this.viewMode = 'creator';
        this.render();
      },
      {
        width: triWidth,
        height: compact ? 44 : 46,
        fontSize: compact ? 10 : 12,
        accent: config.accentColor,
        secondary: true,
      }
    );

    // Utility & Privacy Footer
    const utilityY = height - (compact ? 36 : 38);
    const support = this.add
      .text(width * 0.2, utilityY, 'CONTACT SUPPORT', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '8px' : '10px',
        color: colorHex(COLORS.cyan),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.contactSupport());

    const calibrateLink = this.add
      .text(
        width * 0.5,
        utilityY,
        `AUDIO SYNC (${formatOffsetMs(appState.settings.audioOffsetMs).toUpperCase()})`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(COLORS.highlight),
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.openCalibrationWizard());

    const deleteData = this.add
      .text(
        width * 0.8,
        utilityY,
        this.deleteConfirmation ? 'CONFIRM DELETE DATA' : 'DELETE MY DATA',
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(
            this.deleteConfirmation ? COLORS.danger : COLORS.muted
          ),
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => void this.handleDeleteMyData());
    if (this.actionBusy) deleteData.disableInteractive().setAlpha(0.45);

    const footer = this.add
      .text(
        width / 2,
        height - 15,
        appState.bootstrapError
          ? 'OFFLINE MODE // DAILY SCORES UNRANKED'
          : `${appState.bootstrap?.username ? `u/${appState.bootstrap.username}` : 'GUEST'} // ${appState.bootstrap?.ranked ? 'RANKED READY' : 'UNRANKED'} // BEST COMBO ${appState.progress.bestCombo}x`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(COLORS.muted),
          letterSpacing: 1,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);

    this.layout.add([
      dailyButton,
      practiceButton,
      demoButton,
      ghostButton,
      creatorButton,
      support,
      calibrateLink,
      deleteData,
      footer,
    ]);
  }

  private renderPracticeStudio(width: number, height: number): void {
    if (!this.layout) return;
    const compact = width < 700 || height < 660;
    const activeGenre = GENRES[this.selectedGenre];

    this.layout.add(
      createStageBackground(this, width, height, activeGenre.accentColor)
    );

    const headerY = compact ? 28 : 38;
    const backBtn = this.createMiniChip(
      compact ? 58 : 74,
      headerY,
      '← BACK',
      COLORS.text,
      () => {
        this.audio?.playUiClick(520);
        this.viewMode = 'home';
        this.render();
      }
    );

    const heading = this.add
      .text(width / 2, headerY, 'PRACTICE STUDIO', {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '38px' : '48px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 2.5,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const subtitle = this.add
      .text(width / 2, headerY + (compact ? 26 : 32), 'UNRANKED // NO-FAIL // PICK YOUR GROOVE', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '9px' : '10px',
        color: colorHex(COLORS.magenta),
        letterSpacing: 1.6,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.layout.add([backBtn, heading, subtitle]);

    // World percussion grid (10 grooves)
    const cols = width >= 680 ? 5 : 2;
    const rows = Math.ceil(GENRE_ORDER.length / cols);
    const gridWidth = Math.min(width - 32, cols === 5 ? 840 : 620);
    const gap = compact ? 8 : 12;
    const cardW = (gridWidth - gap * (cols - 1)) / cols;
    const gridStartX = width / 2 - gridWidth / 2;
    const gridStartY = headerY + (compact ? 48 : 60);
    const bottomReserve = compact ? 196 : 224;
    const availableGridH = Math.max(120, height - gridStartY - bottomReserve);
    const cardH = Math.max(
      56,
      Math.min(
        compact ? 88 : 106,
        Math.floor((availableGridH - gap * (rows - 1)) / rows)
      )
    );
    const tightCard = cardH < 82;

    GENRE_ORDER.forEach((genreId, index) => {
      if (!this.layout) return;
      const col = index % cols;
      const row = Math.floor(index / cols);
      const cx = gridStartX + col * (cardW + gap) + cardW / 2;
      const cy = gridStartY + row * (cardH + gap) + cardH / 2;
      const genre = GENRES[genreId];
      const selected = genreId === this.selectedGenre;
      const best = appState.getGenreBest(genreId);

      const card = this.add.container(cx, cy);
      const bg = this.add.graphics();
      drawChamferedRect(
        bg,
        cardW,
        cardH,
        selected ? COLORS.surfaceRaised : COLORS.surface,
        selected ? genre.accentColor : COLORS.muted,
        0.96,
        10,
        selected ? 2.4 : 1.2,
        selected ? 1 : 0.45
      );
      bg.fillStyle(genre.accentColor, selected ? 1 : 0.65);
      bg.fillRect(-cardW / 2 + 10, -cardH / 2, cardW * 0.45, 3);

      const nameText = this.add
        .text(
          -cardW / 2 + 10,
          -cardH / 2 + (tightCard ? 16 : compact ? 22 : 26),
          genre.name.toUpperCase(),
          {
            fontFamily: FONT_DISPLAY,
            fontSize: tightCard ? '21px' : cols === 5 ? '24px' : '28px',
            fontStyle: '600',
            color: colorHex(COLORS.text),
            letterSpacing: 1,
            resolution: TEXT_RESOLUTION,
          }
        )
        .setOrigin(0, 0.5);

      const shortOrigin = genre.origin.split(/[,&]/)[0]?.trim() ?? genre.origin;
      const metaText = this.add
        .text(
          -cardW / 2 + 10,
          -cardH / 2 + (tightCard ? 33 : compact ? 44 : 52),
          `${genre.baseBpm} BPM • ${shortOrigin.toUpperCase()}`,
          {
            fontFamily: FONT_MONO,
            fontSize: tightCard || cols === 5 ? '8px' : '9px',
            color: colorHex(genre.accentColor),
            resolution: TEXT_RESOLUTION,
          }
        )
        .setOrigin(0, 0.5);

      const bestText = this.add
        .text(
          -cardW / 2 + 10,
          cardH / 2 - (tightCard ? 12 : compact ? 15 : 18),
          best ? `BEST ${best.grade} • ${best.score.toLocaleString()}` : 'NEW GROOVE',
          {
            fontFamily: FONT_MONO,
            fontSize: tightCard || cols === 5 ? '8px' : '9px',
            color: colorHex(best ? gradeColor(best.grade) : COLORS.muted),
            resolution: TEXT_RESOLUTION,
          }
        )
        .setOrigin(0, 0.5);

      card.add([bg, nameText, metaText, bestText]);
      card.setSize(cardW, cardH);
      card.setInteractive(
        new Geom.Rectangle(0, 0, cardW, cardH),
        Geom.Rectangle.Contains
      );
      if (card.input) card.input.cursor = 'pointer';
      card.on('pointerup', () => {
        this.audio?.playUiClick(600 + index * 45);
        this.selectedGenre = genreId;
        appState.setPracticeSettings(
          this.selectedGenre,
          this.selectedTier,
          this.selectedTempo
        );
        this.render();
      });

      this.layout.add(card);
    });

    // Difficulty Tier Row
    const controlsTop = gridStartY + rows * (cardH + gap) + (compact ? 14 : 20);
    const tierLabel = this.add
      .text(width / 2, controlsTop, `DIFFICULTY  //  TIER ${this.selectedTier} — ${TIER_NAMES[this.selectedTier]}`, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '9px' : '11px',
        color: colorHex(COLORS.cyan),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.layout.add(tierLabel);

    const tiers: DifficultyTier[] = [1, 2, 3, 4];
    const tierBtnW = Math.min(130, (gridWidth - 30) / 4);
    const tierRowY = controlsTop + (compact ? 30 : 34);
    tiers.forEach((tier, idx) => {
      if (!this.layout) return;
      const bx =
        width / 2 - ((tiers.length - 1) * (tierBtnW + 10)) / 2 + idx * (tierBtnW + 10);
      const selected = tier === this.selectedTier;
      const btn = this.add.container(bx, tierRowY);
      const g = this.add.graphics();
      drawChamferedRect(
        g,
        tierBtnW,
        40,
        selected ? COLORS.surfaceRaised : COLORS.surface,
        selected ? COLORS.cyan : COLORS.muted,
        0.95,
        8,
        selected ? 2 : 1,
        selected ? 0.95 : 0.45
      );
      drawDifficultyDiamonds(
        g,
        -((3 * 13) / 2),
        0,
        tier,
        selected ? COLORS.cyan : COLORS.muted,
        4.5,
        13
      );
      btn.add(g);
      btn.setSize(tierBtnW, 40);
      btn.setInteractive(new Geom.Rectangle(0, 0, tierBtnW, 40), Geom.Rectangle.Contains);
      if (btn.input) btn.input.cursor = 'pointer';
      btn.on('pointerup', () => {
        this.audio?.playUiClick(560 + tier * 60);
        this.selectedTier = tier;
        appState.setPracticeSettings(
          this.selectedGenre,
          this.selectedTier,
          this.selectedTempo
        );
        this.render();
      });
      this.layout.add(btn);
    });

    // Tempo Row
    const tempoTop = tierRowY + (compact ? 36 : 42);
    const effectiveBpm = Math.round(activeGenre.baseBpm * this.selectedTempo);
    const tempoLabel = this.add
      .text(
        width / 2,
        tempoTop,
        `TEMPO  //  ${Math.round(this.selectedTempo * 100)}% (${effectiveBpm} BPM)`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(COLORS.highlight),
          letterSpacing: 1.4,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);
    this.layout.add(tempoLabel);

    const tempoRowY = tempoTop + (compact ? 28 : 32);
    TEMPO_PRESETS.forEach((preset, idx) => {
      if (!this.layout) return;
      const bx =
        width / 2 -
        ((TEMPO_PRESETS.length - 1) * (tierBtnW + 10)) / 2 +
        idx * (tierBtnW + 10);
      const selected = Math.abs(this.selectedTempo - preset) < 0.01;
      const btn = createArcadeButton(
        this,
        bx,
        tempoRowY,
        `${Math.round(preset * 100)}%`,
        () => {
          this.audio?.playUiClick(620 + idx * 50);
          this.selectedTempo = preset;
          appState.setPracticeSettings(
            this.selectedGenre,
            this.selectedTier,
            this.selectedTempo
          );
          this.render();
        },
        {
          width: tierBtnW,
          height: 44,
          fontSize: 13,
          accent: selected ? COLORS.highlight : COLORS.muted,
          secondary: !selected,
        }
      );
      this.layout.add(btn);
    });

    // Launch Practice CTA
    const startBtn = createArcadeButton(
      this,
      width / 2,
      Math.min(height - 36, tempoRowY + (compact ? 54 : 62)),
      `Start ${activeGenre.name} Practice`,
      () => {
        appState.setPracticeSettings(
          this.selectedGenre,
          this.selectedTier,
          this.selectedTempo
        );
        this.startSession({
          mode: 'practice',
          genre: this.selectedGenre,
          tier: this.selectedTier,
          tempoScale: this.selectedTempo,
        });
      },
      {
        width: Math.min(360, width - 40),
        height: compact ? 48 : 54,
        fontSize: 15,
        accent: activeGenre.accentColor,
      }
    );
    this.layout.add(startBtn);
  }

  private renderGrooveCreator(width: number, height: number): void {
    if (!this.layout) return;
    const compact = width < 700 || height < 660;
    const genre = GENRES[this.customDraft.genre];

    this.layout.add(
      createStageBackground(this, width, height, genre.accentColor)
    );

    const headerY = compact ? 26 : 36;
    const backBtn = this.createMiniChip(
      compact ? 56 : 74,
      headerY,
      '← BACK',
      COLORS.text,
      () => {
        this.audio?.playUiClick(520);
        this.viewMode = 'home';
        this.render();
      }
    );
    const importBtn = this.createMiniChip(
      width - (compact ? 64 : 84),
      headerY,
      'IMPORT CODE',
      COLORS.cyan,
      () => void this.importGrooveCode()
    );

    const heading = this.add
      .text(width / 2, headerY, 'GROOVE CREATOR', {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '34px' : '46px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 2.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const titleChip = this.createMiniChip(
      width / 2,
      headerY + (compact ? 30 : 38),
      `✎ ${this.customDraft.title.toUpperCase()}`,
      genre.accentColor,
      () => void this.editCustomTitle()
    );

    this.layout.add([backBtn, importBtn, heading, titleChip]);

    // Genre & BPM Controls
    const controlsY = headerY + (compact ? 68 : 82);
    const genreBtnW = Math.min(260, (width - 40) * 0.52);
    const genreCenterX = width / 2 - (compact ? width * 0.21 : 175);
    const bpmCenterX = width / 2 + (compact ? width * 0.21 : 175);

    const genrePrev = this.createMiniChip(
      genreCenterX - genreBtnW * 0.42,
      controlsY,
      '◀',
      genre.accentColor,
      () => {
        const idx = GENRE_ORDER.indexOf(this.customDraft.genre);
        const nextGenre =
          GENRE_ORDER[(idx - 1 + GENRE_ORDER.length) % GENRE_ORDER.length] ??
          'reggae';
        this.customDraft = { ...this.customDraft, genre: nextGenre };
        appState.setCustomDraft(this.customDraft);
        this.audio?.playUiClick(600);
        this.render();
      },
      38
    );
    const genreLbl = this.add
      .text(genreCenterX, controlsY, genre.name.toUpperCase(), {
        fontFamily: FONT_MONO,
        fontSize: compact ? '10px' : '12px',
        color: colorHex(genre.accentColor),
        letterSpacing: 1,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const genreNext = this.createMiniChip(
      genreCenterX + genreBtnW * 0.42,
      controlsY,
      '▶',
      genre.accentColor,
      () => {
        const idx = GENRE_ORDER.indexOf(this.customDraft.genre);
        const nextGenre = GENRE_ORDER[(idx + 1) % GENRE_ORDER.length] ?? 'reggae';
        this.customDraft = { ...this.customDraft, genre: nextGenre };
        appState.setCustomDraft(this.customDraft);
        this.audio?.playUiClick(640);
        this.render();
      },
      38
    );

    const bpmMinus = this.createMiniChip(
      bpmCenterX - (compact ? 64 : 78),
      controlsY,
      '-5',
      COLORS.highlight,
      () => {
        this.customDraft = {
          ...this.customDraft,
          bpm: Math.max(CUSTOM_GROOVE_MIN_BPM, this.customDraft.bpm - 5),
        };
        appState.setCustomDraft(this.customDraft);
        this.audio?.playUiClick(580);
        this.render();
      },
      42
    );
    const bpmLbl = this.add
      .text(bpmCenterX, controlsY, `${this.customDraft.bpm} BPM`, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '10px' : '12px',
        color: colorHex(COLORS.highlight),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const bpmPlus = this.createMiniChip(
      bpmCenterX + (compact ? 64 : 78),
      controlsY,
      '+5',
      COLORS.highlight,
      () => {
        this.customDraft = {
          ...this.customDraft,
          bpm: Math.min(CUSTOM_GROOVE_MAX_BPM, this.customDraft.bpm + 5),
        };
        appState.setCustomDraft(this.customDraft);
        this.audio?.playUiClick(660);
        this.render();
      },
      42
    );

    this.layout.add([
      genrePrev,
      genreLbl,
      genreNext,
      bpmMinus,
      bpmLbl,
      bpmPlus,
    ]);

    // Subdivision Selector
    const subY = controlsY + (compact ? 38 : 44);
    const subGap = 8;
    const subW = Math.min(132, (width - 40 - subGap * 3) / 4);
    SUBDIVISION_OPTIONS.forEach((sub, idx) => {
      if (!this.layout) return;
      const sx =
        width / 2 -
        ((SUBDIVISION_OPTIONS.length - 1) * (subW + subGap)) / 2 +
        idx * (subW + subGap);
      const selected = this.customDraft.subdivision === sub;
      const chip = this.createMiniChip(
        sx,
        subY,
        `${4 * sub} STEPS`,
        selected ? COLORS.cyan : COLORS.muted,
        () => {
          this.customDraft = {
            ...this.customDraft,
            subdivision: sub,
            pattern: resizeGroovePattern(this.customDraft.pattern, sub),
          };
          appState.setCustomDraft(this.customDraft);
          this.audio?.playUiClick(560 + sub * 50);
          this.render();
        },
        subW
      );
      this.layout.add(chip);
    });

    // Interactive 2-Row Sequencer Grid
    const gridW = Math.min(width - 28, 760);
    const gridH = compact ? Math.min(148, height * 0.25) : 176;
    const gridTop = subY + (compact ? 28 : 34);
    const gridLeft = width / 2 - gridW / 2;

    const frame = this.add
      .graphics()
      .setPosition(width / 2, gridTop + gridH / 2);
    drawChamferedRect(
      frame,
      gridW,
      gridH,
      COLORS.surface,
      genre.accentColor,
      0.95,
      14,
      1.6,
      0.8
    );
    this.layout.add(frame);

    const padLeft = compact ? 38 : 54;
    const laneLeft = gridLeft + padLeft;
    const laneW = gridW - padLeft - 14;
    const steps = 4 * this.customDraft.subdivision;
    const cellW = laneW / steps;
    const highY = gridTop + gridH * 0.34;
    const lowY = gridTop + gridH * 0.7;

    const highLbl = this.add
      .text(gridLeft + padLeft * 0.5, highY, 'HI', {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        fontStyle: 'bold',
        color: colorHex(COLORS.magenta),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const lowLbl = this.add
      .text(gridLeft + padLeft * 0.5, lowY, 'LO', {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        fontStyle: 'bold',
        color: colorHex(COLORS.cyan),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.layout.add([highLbl, lowLbl]);

    const gridLines = this.add.graphics();
    for (let step = 0; step < steps; step += 1) {
      const cx = laneLeft + (step + 0.5) * cellW;
      const isBeat = step % this.customDraft.subdivision === 0;
      if (isBeat) {
        const bx = laneLeft + step * cellW;
        gridLines.lineStyle(1, COLORS.white, 0.2);
        gridLines.lineBetween(bx, gridTop + 14, bx, gridTop + gridH - 12);
        const beatNum = this.add
          .text(
            bx + 5,
            gridTop + 10,
            `${Math.floor(step / this.customDraft.subdivision) + 1}`,
            {
              fontFamily: FONT_MONO,
              fontSize: '9px',
              color: colorHex(COLORS.muted),
              resolution: TEXT_RESOLUTION,
            }
          )
          .setOrigin(0, 0.5);
        this.layout.add(beatNum);
      }

      const hasHigh = stepHasVoice(this.customDraft.pattern, step, 'high');
      const hasLow = stepHasVoice(this.customDraft.pattern, step, 'low');

      if (hasHigh && hasLow) {
        gridLines.lineStyle(2.5, COLORS.highlight, 0.78);
        gridLines.lineBetween(cx, highY, cx, lowY);
      }

      const highSize = Math.min(13, cellW * 0.34);
      const lowSize = Math.min(13, cellW * 0.34);

      // High diamond cell
      gridLines.fillStyle(
        hasHigh ? COLORS.magenta : COLORS.surfaceRaised,
        hasHigh ? 0.96 : 0.65
      );
      gridLines.lineStyle(
        1.5,
        hasHigh ? COLORS.white : COLORS.magenta,
        hasHigh ? 0.95 : 0.38
      );
      gridLines.beginPath();
      gridLines.moveTo(cx, highY - highSize);
      gridLines.lineTo(cx + highSize, highY);
      gridLines.lineTo(cx, highY + highSize);
      gridLines.lineTo(cx - highSize, highY);
      gridLines.closePath();
      gridLines.fillPath();
      gridLines.strokePath();

      // Low circle cell
      gridLines.fillStyle(
        hasLow ? COLORS.cyan : COLORS.surfaceRaised,
        hasLow ? 0.96 : 0.65
      );
      gridLines.lineStyle(
        1.5,
        hasLow ? COLORS.white : COLORS.cyan,
        hasLow ? 0.95 : 0.38
      );
      gridLines.fillCircle(cx, lowY, lowSize);
      gridLines.strokeCircle(cx, lowY, lowSize);

      // Touch zones for each cell
      const hitW = Math.max(18, cellW);
      const hitH = gridH * 0.36;
      const highZone = this.add
        .zone(cx, highY, hitW, hitH)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          void this.audio?.unlock();
          this.audio?.playVoice('high', this.customDraft.genre);
          this.customDraft = {
            ...this.customDraft,
            pattern: togglePatternStep(this.customDraft.pattern, step, 'high'),
          };
          appState.setCustomDraft(this.customDraft);
          this.render();
        });
      const lowZone = this.add
        .zone(cx, lowY, hitW, hitH)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          void this.audio?.unlock();
          this.audio?.playVoice('low', this.customDraft.genre);
          this.customDraft = {
            ...this.customDraft,
            pattern: togglePatternStep(this.customDraft.pattern, step, 'low'),
          };
          appState.setCustomDraft(this.customDraft);
          this.render();
        });
      this.layout.add([highZone, lowZone]);
    }

    this.previewPlayhead = this.add
      .rectangle(laneLeft, gridTop + gridH / 2, 3, gridH - 22, COLORS.success, 0.9)
      .setVisible(false);
    this.layout.add([gridLines, this.previewPlayhead]);

    // Action Row 1: Preview / Random / Clear / Test Play
    const act1Y = gridTop + gridH + (compact ? 32 : 42);
    const actGap = compact ? 6 : 10;
    const actW = Math.min(165, (width - 36 - actGap * 3) / 4);
    const previewBtn = createArcadeButton(
      this,
      width / 2 - actW * 1.5 - actGap * 1.5,
      act1Y,
      '▶ Preview',
      () => {
        void this.audio?.unlock().then(() => {
          if (!this.audio) return;
          this.stopPreview();
          const pattern = customGrooveToPattern(this.customDraft, 'preview');
          const durationMs = phraseDurationMs(pattern);
          this.audio.schedulePattern(pattern, this.audio.now + 0.04, true);
          if (this.previewPlayhead) {
            this.previewPlayhead.setPosition(laneLeft, gridTop + gridH / 2).setVisible(true);
            this.previewTween = this.tweens.add({
              targets: this.previewPlayhead,
              x: laneLeft + laneW,
              duration: durationMs,
              onComplete: () => this.previewPlayhead?.setVisible(false),
            });
          }
        });
      },
      {
        width: actW,
        height: 44,
        fontSize: compact ? 10 : 12,
        accent: COLORS.success,
      }
    );

    const randomBtn = createArcadeButton(
      this,
      width / 2 - actW * 0.5 - actGap * 0.5,
      act1Y,
      'Random',
      () => {
        const chars = ['-', '-', 'l', 'h', 'b'];
        let nextPattern = '';
        for (let i = 0; i < steps; i += 1) {
          if (i === 0) {
            nextPattern += 'l';
          } else {
            nextPattern += chars[Math.floor(Math.random() * chars.length)] ?? '-';
          }
        }
        this.customDraft = { ...this.customDraft, pattern: nextPattern };
        appState.setCustomDraft(this.customDraft);
        this.audio?.playUiClick(660);
        this.render();
      },
      {
        width: actW,
        height: 44,
        fontSize: compact ? 10 : 12,
        accent: COLORS.highlight,
        secondary: true,
      }
    );

    const clearBtn = createArcadeButton(
      this,
      width / 2 + actW * 0.5 + actGap * 0.5,
      act1Y,
      'Clear',
      () => {
        this.customDraft = {
          ...this.customDraft,
          pattern: '-'.repeat(steps),
        };
        appState.setCustomDraft(this.customDraft);
        this.audio?.playUiClick(500);
        this.render();
      },
      {
        width: actW,
        height: 44,
        fontSize: compact ? 10 : 12,
        accent: COLORS.muted,
        secondary: true,
      }
    );

    const testBtn = createArcadeButton(
      this,
      width / 2 + actW * 1.5 + actGap * 1.5,
      act1Y,
      'Test Play',
      () => {
        const check = validateCustomGroove(this.customDraft);
        if (!check.ok) {
          showToast(check.error);
          return;
        }
        this.startSession({
          mode: 'custom',
          genre: check.value.genre,
          tier: 1,
          tempoScale: 1,
          customGroove: check.value,
          customRanked: false,
        });
      },
      {
        width: actW,
        height: 44,
        fontSize: compact ? 10 : 12,
        accent: COLORS.cyan,
        secondary: true,
      }
    );

    // Action Row 2: Copy Code / Post Challenge
    const act2Y = Math.min(height - 34, act1Y + (compact ? 52 : 58));
    const shareW = Math.min(260, (width - 44) / 2);
    const copyBtn = createArcadeButton(
      this,
      width / 2 - shareW * 0.53,
      act2Y,
      'Copy Code',
      () => {
        const check = validateCustomGroove(this.customDraft);
        if (!check.ok) {
          showToast(check.error);
          return;
        }
        const code = encodeCustomGrooveCode(check.value);
        void this.copyGrooveText(code, 'Groove code');
      },
      {
        width: shareW,
        height: 46,
        fontSize: compact ? 12 : 13,
        accent: COLORS.magenta,
        secondary: true,
      }
    );

    const postBtn = createArcadeButton(
      this,
      width / 2 + shareW * 0.53,
      act2Y,
      this.actionBusy
        ? 'Posting…'
        : `Post to r/${appState.bootstrap?.subredditName ?? 'tempo_jam'}`,
      () => void this.publishCustomChallenge(),
      {
        width: shareW,
        height: 46,
        fontSize: compact ? 11 : 13,
        accent: genre.accentColor,
        disabled: this.actionBusy,
      }
    );

    this.layout.add([
      previewBtn,
      randomBtn,
      clearBtn,
      testBtn,
      copyBtn,
      postBtn,
    ]);
  }

  private createMiniChip(
    x: number,
    y: number,
    label: string,
    accent: number,
    onTap: () => void,
    minWidth = 96
  ): GameObjects.Container {
    const container = this.add.container(x, y);
    const text = this.add
      .text(0, 0, label, {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        color: colorHex(accent),
        letterSpacing: 1,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const w = Math.max(minWidth, text.width + 22);
    const h = 30;
    const bg = this.add.graphics();
    drawChamferedRect(bg, w, h, COLORS.surface, accent, 0.9, 6, 1, 0.55);
    container.add([bg, text]);
    container.setSize(w, h);
    container.setInteractive(new Geom.Rectangle(0, 0, w, h), Geom.Rectangle.Contains);
    if (container.input) container.input.cursor = 'pointer';
    container.on('pointerup', onTap);
    return container;
  }
}

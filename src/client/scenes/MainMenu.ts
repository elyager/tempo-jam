import { GameObjects, Scene } from 'phaser';
import {
  navigateTo,
  showLoginPrompt,
  showToast,
} from '@devvit/web/client';
import { GENRES, getDailyConfig } from '../../shared/rhythm';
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
} from '../theme';

export class MainMenu extends Scene {
  private layout: GameObjects.Container | null = null;
  private loading = true;
  private actionBusy = false;
  private deleteConfirmation = false;

  constructor() {
    super('MainMenu');
  }

  create(): void {
    this.game.loop.setFPSLimit(30);
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
    });
    void this.loadDaily();
  }

  private async loadDaily(): Promise<void> {
    await appState.loadBootstrap();
    this.loading = false;
    this.render();
  }

  private startSession(options: SessionOptions): void {
    const nextScene = appState.settings.tutorialComplete ? 'Game' : 'Tutorial';
    this.scene.start(nextScene, options);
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

  private render(): void {
    this.layout?.destroy(true);
    const { width, height } = this.scale;
    const compact = width < 720 || height < 650;
    this.cameras.resize(width, height);
    this.layout = this.add.container(0, 0);

    const daily = appState.bootstrap?.daily ?? getDailyConfig();
    const config = GENRES[daily.genre];
    this.layout.add(
      createStageBackground(this, width, height, config.accentColor)
    );

    const topLabel = this.add
      .text(width / 2, compact ? 30 : 42, 'DAILY RHYTHM // SERVER-VALIDATED', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '9px' : '11px',
        color: colorHex(config.accentColor),
        letterSpacing: 2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const titleSize = compact ? Math.min(68, width * 0.14) : 88;
    const title = this.add
      .text(width / 2, compact ? 78 : 104, 'TEMPO JAM', {
        fontFamily: FONT_DISPLAY,
        fontSize: `${titleSize}px`,
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    title.setShadow(5, 0, colorHex(COLORS.magenta), 0, true, false);

    const panelWidth = Math.min(width - 36, compact ? 560 : 700);
    const panelHeight = compact ? Math.min(260, height * 0.41) : 292;
    const panelY = compact ? height * 0.43 : height * 0.46;
    const panel = this.add.graphics().setPosition(width / 2, panelY);
    drawChamferedRect(
      panel,
      panelWidth,
      panelHeight,
      COLORS.surface,
      config.accentColor,
      0.96,
      18
    );

    const contentLeft = width / 2 - panelWidth / 2 + (compact ? 24 : 36);
    const section = createSectionLabel(
      this,
      contentLeft,
      panelY - panelHeight / 2 + 30,
      "TODAY'S GROOVE",
      config.accentColor
    );
    const genre = this.add
      .text(contentLeft, panelY - 50, config.name.toUpperCase(), {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '48px' : '64px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);
    const origin = this.add
      .text(
        contentLeft,
        panelY + 2,
        `${config.origin.toUpperCase()}  •  ${config.baseBpm} BPM`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '9px' : '11px',
          color: colorHex(config.accentColor),
          letterSpacing: 1,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0.5);
    const description = this.add
      .text(contentLeft, panelY + 38, config.description, {
        fontFamily: FONT_UI,
        fontSize: compact ? '13px' : '16px',
        color: colorHex(COLORS.text),
        wordWrap: { width: panelWidth * 0.52 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);

    const socialSummary = appState.bootstrap
      ? appState.bootstrap.rival
        ? `#${appState.bootstrap.playerRank} // ${appState.bootstrap.rival.gap.toLocaleString()} TO PASS u/${appState.bootstrap.rival.username}\n${appState.bootstrap.participantCount} PLAYERS // ${appState.bootstrap.streak.current}-DAY STREAK`
        : `${appState.bootstrap.participantCount} PLAYERS // ${appState.bootstrap.hasRanked ? `RANK #${appState.bootstrap.playerRank ?? '—'}` : 'FIRST RUN SETS YOUR RANK'}\n${appState.bootstrap.streak.current}-DAY STREAK // ${appState.bootstrap.streak.freezeAvailable ? 'FREEZE READY' : 'FREEZE USED'}`
      : 'LOADING TODAY’S COMPETITION';
    const social = this.add
      .text(contentLeft, panelY + 92, socialSummary, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '8px' : '10px',
        color: colorHex(COLORS.highlight),
        lineSpacing: 5,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);

    const performer = this.add
      .sprite(
        width / 2 + panelWidth * 0.28,
        panelY + panelHeight * 0.35,
        'crew',
        config.mascotFrame
      )
      .setOrigin(0.5, 1)
      .setDisplaySize(compact ? 180 : 220, compact ? 180 : 220);
    if (daily.genre === 'funk') performer.setCrop(0, 0, 480, 512);

    const topEntries = appState.bootstrap?.leaderboard ?? [];
    performer.setVisible(topEntries.length === 0);
    const boardX = width / 2 + panelWidth * 0.1;
    const boardHeader = createSectionLabel(
      this,
      boardX,
      panelY - panelHeight / 2 + 30,
      'TOP 10 // THIS POST',
      COLORS.magenta
    ).setVisible(topEntries.length > 0);
    const board = this.add
      .text(
        boardX,
        panelY - panelHeight * 0.28,
        topEntries
          .map(
            (entry) =>
              `${entry.rank.toString().padStart(2, '0')}  ${entry.isCurrentUser ? 'YOU' : `u/${entry.username}`}  ${entry.score.toLocaleString()}`
          )
          .join('\n'),
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '7px' : '9px',
          color: colorHex(COLORS.text),
          lineSpacing: compact ? 4 : 6,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0, 0)
      .setVisible(topEntries.length > 0);

    const buttonY = Math.min(height - 82, panelY + panelHeight / 2 + 48);
    const buttonWidth = Math.min(250, (width - 58) / 2);
    const dailyButton = createArcadeButton(
      this,
      width / 2 - buttonWidth * 0.53,
      buttonY,
      this.loading
        ? 'Loading Daily'
        : appState.bootstrap?.hasRanked
          ? 'Practice Today'
          : 'Play Ranked Daily',
      () => {
        if (this.loading) return;
        this.startSession({
          mode: 'daily',
          genre: daily.genre,
          tier: 1,
          tempoScale: 1,
        });
      },
      { width: buttonWidth, height: compact ? 44 : 50, fontSize: 14 }
    );
    const practiceButton = createArcadeButton(
      this,
      width / 2 + buttonWidth * 0.53,
      buttonY,
      'Practice',
      () =>
        this.startSession({
          mode: 'practice',
          genre: appState.settings.practiceGenre,
          tier: appState.settings.practiceTier,
          tempoScale: appState.settings.practiceTempo,
        }),
      {
        width: buttonWidth,
        height: compact ? 44 : 50,
        fontSize: 14,
        accent: COLORS.magenta,
        secondary: true,
      }
    );
    const demoButton = createArcadeButton(
      this,
      width / 2,
      Math.min(height - 66, buttonY + (compact ? 54 : 60)),
      'Demo Tour // 6 Grooves',
      () => this.startSession(createDemoSession(0)),
      {
        width: Math.min(520, width - 36),
        height: compact ? 42 : 48,
        fontSize: compact ? 12 : 14,
        accent: COLORS.highlight,
      }
    );
    const utilityY = height - (compact ? 43 : 47);
    const support = this.add
      .text(width * 0.3, utilityY, 'CONTACT SUPPORT', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '8px' : '10px',
        color: colorHex(COLORS.cyan),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.contactSupport());
    const deleteData = this.add
      .text(
        width * 0.7,
        utilityY,
        this.deleteConfirmation ? 'CONFIRM DELETE DATA' : 'DELETE MY DATA',
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(
            this.deleteConfirmation ? COLORS.highlight : COLORS.muted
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
        height - 18,
        appState.bootstrapError
          ? 'OFFLINE MODE // DAILY SCORES UNRANKED'
          : `${appState.bootstrap?.username ?? 'GUEST'} // ${appState.bootstrap?.ranked ? 'RANKED' : 'UNRANKED'}`,
        {
          fontFamily: FONT_MONO,
          fontSize: compact ? '8px' : '10px',
          color: colorHex(COLORS.muted),
          letterSpacing: 1.1,
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);

    this.layout.add([
      topLabel,
      title,
      panel,
      section,
      genre,
      origin,
      description,
      social,
      performer,
      boardHeader,
      board,
      dailyButton,
      practiceButton,
      demoButton,
      support,
      deleteData,
      footer,
    ]);
  }
}

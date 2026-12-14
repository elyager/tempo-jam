import { context, requestExpandedMode } from '@devvit/web/client';
import { CUSTOM_CHALLENGE_PHRASES } from '../shared/customGroove';
import { GENRES, getDailyConfig } from '../shared/rhythm';
import { trpc } from './api';
import '@fontsource/teko/latin-600.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

const sectionLabel =
  document.querySelector<HTMLDivElement>('.section-label');
const startButton = document.querySelector<HTMLButtonElement>('#start-button');
const startLabel = document.querySelector<HTMLSpanElement>('#start-label');
const dailyTitle = document.querySelector<HTMLHeadingElement>('#daily-title');
const dailyStyle = document.querySelector<HTMLParagraphElement>('#daily-style');
const player = document.querySelector<HTMLParagraphElement>('#player');
const socialProof =
  document.querySelector<HTMLParagraphElement>('#social-proof');
const countdown = document.querySelector<HTMLParagraphElement>('#countdown');
const streakPill = document.querySelector<HTMLSpanElement>('#streak-pill');

if (
  !sectionLabel ||
  !startButton ||
  !startLabel ||
  !dailyTitle ||
  !dailyStyle ||
  !player ||
  !socialProof ||
  !countdown ||
  !streakPill
) {
  throw new Error('TempoJam splash markup is incomplete.');
}

const sectionLabelElement = sectionLabel;
const dailyTitleElement = dailyTitle;
const dailyStyleElement = dailyStyle;
const playerElement = player;
const socialProofElement = socialProof;
const countdownElement = countdown;
const startLabelElement = startLabel;
const streakPillElement = streakPill;

function applyGenreTheme(accentColor: number): void {
  const hex = `#${accentColor.toString(16).padStart(6, '0')}`;
  document.documentElement.style.setProperty('--genre-accent', hex);
}

const daily = getDailyConfig();
const genre = GENRES[daily.genre];
applyGenreTheme(genre.accentColor);
dailyTitle.textContent = genre.name.toUpperCase();
dailyStyle.textContent = `${genre.origin.toUpperCase()}  •  ${genre.baseBpm} BPM`;
player.textContent = context?.username
  ? `u/${context.username}, ${genre.description.toLowerCase()}`
  : `${genre.description} Sign in to rank.`;

function updateCountdown(): void {
  const now = new Date();
  const nextJam = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 5)
  );
  if (nextJam.getTime() <= now.getTime()) {
    nextJam.setUTCDate(nextJam.getUTCDate() + 1);
  }
  const remainingSeconds = Math.max(
    0,
    Math.floor((nextJam.getTime() - now.getTime()) / 1000)
  );
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  countdownElement.textContent = `NEXT JAM IN ${hours.toString().padStart(2, '0')}H ${minutes.toString().padStart(2, '0')}M UTC`;
}

async function loadSocialProof(): Promise<void> {
  try {
    const bootstrap = await trpc.game.bootstrap.query();
    const custom =
      bootstrap.postKind === 'custom' ? bootstrap.customChallenge : null;
    const serverGenre = GENRES[custom?.genre ?? bootstrap.daily.genre];
    applyGenreTheme(serverGenre.accentColor);
    if (custom) {
      sectionLabelElement.textContent = `COMMUNITY GROOVE • u/${custom.creatorName.toUpperCase()}`;
      dailyTitleElement.textContent = custom.title.toUpperCase();
      dailyStyleElement.textContent = `${serverGenre.name.toUpperCase()}  •  ${custom.bpm} BPM  •  ${CUSTOM_CHALLENGE_PHRASES} PHRASES`;
      playerElement.textContent = `Play u/${custom.creatorName}'s custom two-pad pattern and climb the post leaderboard.`;
      startLabelElement.textContent = bootstrap.hasRanked
        ? 'PRACTICE & REMIX'
        : 'PLAY CHALLENGE';
    } else {
      dailyTitleElement.textContent = serverGenre.name.toUpperCase();
      dailyStyleElement.textContent = `${serverGenre.origin.toUpperCase()}  •  ${serverGenre.baseBpm} BPM`;
      if (bootstrap.hasRanked) {
        startLabelElement.textContent = 'PRACTICE & EXPLORE';
      }
    }

    if (bootstrap.streak.current > 0) {
      streakPillElement.hidden = false;
      streakPillElement.textContent = `🔥 ${bootstrap.streak.current}-DAY STREAK`;
    }

    const leader = bootstrap.leaderboard[0];
    if (bootstrap.hasRanked && bootstrap.playerRank !== null) {
      socialProofElement.textContent = `YOUR RANK #${bootstrap.playerRank} OF ${bootstrap.participantCount}  •  BEST ${bootstrap.playerBest.toLocaleString()}`;
    } else if (leader) {
      socialProofElement.textContent = `${bootstrap.participantCount} PLAYERS  •  #1 u/${leader.username} (${leader.score.toLocaleString()})`;
    } else {
      socialProofElement.textContent = custom
        ? 'BE THE FIRST PLAYER ON THIS GROOVE BOARD'
        : 'BE THE FIRST PLAYER ON TODAY’S BOARD';
    }
  } catch {
    socialProofElement.textContent = 'DAILY RANKINGS LOAD IN THE GAME';
  }
}

updateCountdown();
window.setInterval(updateCountdown, 60_000);
void loadSocialProof();

startButton.addEventListener('click', (event) => {
  requestExpandedMode(event, 'game');
});

import { context, requestExpandedMode } from '@devvit/web/client';
import { GENRES, getDailyConfig } from '../shared/rhythm';
import { trpc } from './api';
import '@fontsource/teko/latin-600.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

const startButton = document.querySelector<HTMLButtonElement>('#start-button');
const dailyTitle = document.querySelector<HTMLHeadingElement>('#daily-title');
const dailyStyle = document.querySelector<HTMLParagraphElement>('#daily-style');
const player = document.querySelector<HTMLParagraphElement>('#player');
const socialProof =
  document.querySelector<HTMLParagraphElement>('#social-proof');
const countdown = document.querySelector<HTMLParagraphElement>('#countdown');

if (
  !startButton ||
  !dailyTitle ||
  !dailyStyle ||
  !player ||
  !socialProof ||
  !countdown
) {
  throw new Error('TempoJam splash markup is incomplete.');
}

const socialProofElement = socialProof;
const countdownElement = countdown;

const daily = getDailyConfig();
const genre = GENRES[daily.genre];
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
  countdownElement.textContent = `NEXT JAM IN ${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} UTC`;
}

async function loadSocialProof(): Promise<void> {
  try {
    const bootstrap = await trpc.game.bootstrap.query();
    const leader = bootstrap.leaderboard[0];
    socialProofElement.textContent = leader
      ? `${bootstrap.participantCount} PLAYERS  •  #1 u/${leader.username} ${leader.score.toLocaleString()}`
      : 'BE THE FIRST PLAYER ON TODAY’S BOARD';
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

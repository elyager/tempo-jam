export const RETENTION_SECONDS = 30 * 24 * 60 * 60;

export const LEGACY_DAILY_POSTS_KEY = 'tempojam:daily-posts:v1';
export const LEGACY_STREAKS_KEY = 'tempojam:streaks:v1';
export const LEGACY_JOINED_KEY = 'tempojam:joined:v1';

export function leaderboardKey(postId: string): string {
  return `tempojam:leaderboard:v2:${postId}`;
}

export function namesKey(postId: string): string {
  return `tempojam:names:v2:${postId}`;
}

export function attemptsKey(postId: string): string {
  return `tempojam:attempts:v1:${postId}`;
}

export function postMetadataKey(postId: string): string {
  return `tempojam:post:v1:${postId}`;
}

export function dailyPostKey(dateKey: string): string {
  return `tempojam:daily-post:v2:${dateKey}`;
}

export function streakKey(userId: string): string {
  return `tempojam:streak:v2:${userId}`;
}

export function joinedKey(userId: string): string {
  return `tempojam:joined:v2:${userId}`;
}

export function playerPostsKey(userId: string): string {
  return `tempojam:player-posts:v1:${userId}`;
}

export function ghostsKey(postId: string): string {
  return `tempojam:ghosts:v1:${postId}`;
}

export function weeklyLeaderboardKey(weekKey: string): string {
  return `tempojam:weekly-leaderboard:v1:${weekKey}`;
}

export function weeklyNamesKey(weekKey: string): string {
  return `tempojam:weekly-names:v1:${weekKey}`;
}

export function weeklyUserDaysKey(weekKey: string, userId: string): string {
  return `tempojam:weekly-days:v1:${weekKey}:${userId}`;
}

export function playerWeeksKey(userId: string): string {
  return `tempojam:player-weeks:v1:${userId}`;
}

export function customPostCooldownKey(userId: string): string {
  return `tempojam:custom-cooldown:v1:${userId}`;
}

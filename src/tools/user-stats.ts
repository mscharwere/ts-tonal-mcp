import TonalClient from '@dlwiest/ts-tonal-client';
import { MCPResponse } from '../types/index.js';
import { DEFAULTS } from '../constants.js';
import { activityTitle, isExternalActivity } from '../utils/activity-summaries.js';
import { newestFirst, relativeDayLabel } from '../utils/relative-day.js';

export async function getUserStats(client: TonalClient): Promise<MCPResponse> {
  const [userInfo, stats, streak] = await Promise.all([
    client.getUserInfo(),
    client.getUserStatistics(),
    client.getCurrentStreak(),
  ]);

  let report = `# Fitness Stats\n\n`;

  report += `## Profile\n`;
  report += `**${userInfo.firstName} ${userInfo.lastName}** - Level ${userInfo.level}\n`;
  if (userInfo.location) {
    report += `- **Location**: ${userInfo.location}\n`;
  }
  report += `\n`;

  report += `## Lifetime Stats\n`;
  report += `- **Total Workouts**: ${stats.workouts.total.toLocaleString()}\n`;
  report += `- **Total Volume**: ${stats.volume.total.toLocaleString()} lbs\n`;
  report += `- **Total Time**: ${Math.round(stats.workouts.totalDuration / 3600)} hours\n`;
  report += `- **Average per Workout**: ${stats.volume.avgVolumePerWorkout.toLocaleString()} lbs\n`;
  report += `- **Unique Movements**: ${stats.movements.total}\n`;
  report += `\n`;

  report += `## Current Streak\n`;
  report += `- **Current**: ${streak.currentStreak} workout${streak.currentStreak !== 1 ? 's' : ''}\n`;
  report += `- **Personal Best**: ${streak.maxStreak} workout${streak.maxStreak !== 1 ? 's' : ''}\n`;

  if (streak.currentStreak > 0 && streak.maxStreak > 0) {
    const progress = Math.round((streak.currentStreak / streak.maxStreak) * 100);
    report += `- **Progress to PB**: ${progress}%\n`;
  }

  return {
    content: [{ type: 'text' as const, text: report }],
  };
}

export async function getRecentProgress(client: TonalClient): Promise<MCPResponse> {
  const [dailyMetrics, activities] = await Promise.all([
    client.getDailyMetrics(DEFAULTS.DAILY_METRICS_DAYS),
    client.getActivitySummaries().then(newestFirst),
  ]);

  let report = `# Recent Progress (${DEFAULTS.DAILY_METRICS_DAYS} days)\n\n`;

  // Analyze daily metrics
  const activeDays = dailyMetrics.filter(day => day.totalWorkouts > 0);
  const totalDays = dailyMetrics.length;
  const workoutFrequency = totalDays > 0 ? (activeDays.length / totalDays) * 100 : 0;
  const totalVolume = activeDays.reduce((sum, day) => sum + day.totalVolume, 0);
  const avgDuration = activeDays.length > 0
    ? activeDays.reduce((sum, day) => sum + day.totalDuration, 0) / activeDays.length / 60
    : 0;

  report += `## Monthly Overview\n`;
  report += `- **Workout Days**: ${activeDays.length} out of ${totalDays} (${workoutFrequency.toFixed(1)}%)\n`;
  report += `- **Total Volume**: ${totalVolume.toLocaleString()} lbs\n`;
  report += `- **Average Workout**: ${Math.round(avgDuration)} minutes\n`;

  report += `\n## Recent Activity\n`;

  if (activities.length === 0) {
    report += `No recent activities found.\n`;
  } else {
    activities.slice(0, 5).forEach((activity, index) => {
      const timeAgo = relativeDayLabel(activity.timestamp, activity.timeZone);
      const minutes = Math.round(activity.duration / 60);

      report += `${index + 1}. **${activityTitle(activity)}** (${timeAgo})\n`;
      report += isExternalActivity(activity)
        ? `   - External | ${minutes} min\n`
        : `   - ${activity.totalVolume.toLocaleString()} lbs | ${minutes} min\n`;
    });
  }

  return {
    content: [{ type: 'text' as const, text: report }],
  };
}
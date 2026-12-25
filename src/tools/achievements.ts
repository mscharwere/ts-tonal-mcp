import TonalClient from '@dlwiest/ts-tonal-client';
import type { TonalAchievementStats, TonalEarnedAchievement } from '@dlwiest/ts-tonal-client';
import { MCPResponse } from '../types/index.js';
import { handleToolError } from '../utils/error-handler.js';
import { validateOptionalPositiveInteger } from '../utils/validation.js';

const DEFAULT_EARNED_LIMIT = 15;

/**
 * Wraps TonalClient#getAchievements() and #getAchievementStats() in a single compacted view --
 * progress toward the next milestones plus a recent-first list of what's already been earned.
 * Intended to eventually feed a motivational tile on the kids' Nexus dashboard (separate
 * follow-on, not part of this tool).
 *
 * getAchievements() returns the full earned history unbounded, with no documented sort-order
 * guarantee. TonalEarnedAchievement does carry createdAt (and localTimestamp), so this sorts
 * defensively by createdAt (most-recent-first) rather than trusting API order. If a future
 * client version ever drops all timestamp fields from the type, that limitation should be noted
 * here plainly rather than silently presenting arbitrary order as chronological.
 */
export async function getTonalAchievements(
  client: TonalClient,
  args?: Record<string, unknown>
): Promise<MCPResponse> {
  try {
    const limit = validateOptionalPositiveInteger(args?.limit, 'limit') ?? DEFAULT_EARNED_LIMIT;
    const [stats, earned]: [TonalAchievementStats, TonalEarnedAchievement[]] = await Promise.all([
      client.getAchievementStats(),
      client.getAchievements(),
    ]);

    let report = `# Tonal Achievements\n\n`;

    report += `## Progress\n`;
    // totalAchievements counts distinct achievements; the earned list repeats a badge once per
    // time it was earned, so the two numbers legitimately differ.
    report += `- **Total Achievements Earned** (distinct): ${stats.totalAchievements}\n`;
    report += `- **Times Earned** (including repeat badges): ${earned.length}\n\n`;

    if (stats.nextMilestones.length > 0) {
      report += `## Next Milestones\n`;
      stats.nextMilestones.forEach(milestone => {
        report += `- **${milestone.name}** (target: ${milestone.value.toLocaleString()}) -- ${milestone.description}\n`;
      });
      report += `\n`;
    }

    if (earned.length === 0) {
      report += `## Recently Earned\n\n_No achievements earned yet._\n`;
      return { content: [{ type: 'text' as const, text: report }] };
    }

    // Sorted defensively by createdAt (most-recent-first) rather than trusting API order, since
    // getAchievements() documents no sort-order guarantee for the returned list.
    const sorted = [...earned].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    report += `## Recently Earned (${sorted.length} total, most recent first)\n`;
    sorted.slice(0, limit).forEach(achievement => {
      const category = achievement.achievement?.achievementCategory?.name;
      report += `- **${achievement.name}** -- ${achievement.createdAt}${category ? ` (${category})` : ''}\n`;
    });

    if (sorted.length > limit) {
      report += `\n_...and ${sorted.length - limit} more._\n`;
    }

    return { content: [{ type: 'text' as const, text: report }] };
  } catch (error) {
    return handleToolError(error, 'get_tonal_achievements');
  }
}

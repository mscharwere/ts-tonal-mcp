import TonalClient from '@dlwiest/ts-tonal-client';
import { MUSCLE_READINESS } from '../constants.js';
import { MCPResponse } from '../types/index.js';

function average(muscles: Record<string, number>): number {
  const values = Object.values(muscles);
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function statusLabel(percentage: number): string {
  if (percentage >= MUSCLE_READINESS.EXCELLENT) return 'ready';
  return percentage >= MUSCLE_READINESS.GOOD ? 'moderate' : 'recovering';
}

export async function getMuscleReadiness(client: TonalClient): Promise<MCPResponse> {
  const readiness = await client.getMuscleReadiness();
  
  // Group muscles by body region
  const upperBody = {
    Chest: readiness.Chest,
    Shoulders: readiness.Shoulders,
    Back: readiness.Back,
    Triceps: readiness.Triceps,
    Biceps: readiness.Biceps,
  };
  
  const core = {
    Abs: readiness.Abs,
    Obliques: readiness.Obliques,
  };
  
  const lowerBody = {
    Quads: readiness.Quads,
    Glutes: readiness.Glutes,
    Hamstrings: readiness.Hamstrings,
    Calves: readiness.Calves,
  };

  // Only the known muscles count, so a metadata key added by Tonal cannot turn the average into NaN.
  const knownMuscles = { ...upperBody, ...core, ...lowerBody };

  const upperAvg = average(upperBody);
  const coreAvg = average(core);
  const lowerAvg = average(lowerBody);
  const overallAvg = average(knownMuscles);

  const needsRecovery = Object.entries(knownMuscles)
    .filter(([_, percentage]) => percentage < MUSCLE_READINESS.NEEDS_RECOVERY);

  let report = `# Muscle Readiness\n\n`;
  report += `**Overall Readiness: ${overallAvg}%**\n\n`;
  
  report += `## Regional Breakdown\n`;
  report += `- **Upper Body**: ${upperAvg}% average\n`;
  report += `- **Core**: ${coreAvg}% average\n`;
  report += `- **Lower Body**: ${lowerAvg}% average\n\n`;

  report += `## Detailed Readiness\n`;
  report += `### Upper Body\n`;
  Object.entries(upperBody).forEach(([muscle, percentage]) => {
    report += `- ${muscle}: ${percentage}% (${statusLabel(percentage)})\n`;
  });

  report += `\n### Core\n`;
  Object.entries(core).forEach(([muscle, percentage]) => {
    report += `- ${muscle}: ${percentage}% (${statusLabel(percentage)})\n`;
  });

  report += `\n### Lower Body\n`;
  Object.entries(lowerBody).forEach(([muscle, percentage]) => {
    report += `- ${muscle}: ${percentage}% (${statusLabel(percentage)})\n`;
  });

  if (needsRecovery.length > 0) {
    report += `\n## Recovery Needed\n`;
    report += `Muscle groups below ${MUSCLE_READINESS.NEEDS_RECOVERY}% readiness:\n`;
    needsRecovery.forEach(([muscle, percentage]) => {
      report += `- ${muscle}: ${percentage}%\n`;
    });
  } else {
    report += `\n## Recovery Status\n`;
    report += `All muscle groups are at or above ${MUSCLE_READINESS.NEEDS_RECOVERY}% readiness.\n`;
  }

  return {
    content: [
      {
        type: 'text' as const,
        text: report,
      },
    ],
  };
}
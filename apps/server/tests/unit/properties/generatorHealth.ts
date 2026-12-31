import { appendFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { expect } from 'vitest';

const LINE_PATTERN = /^(.*?)\.\.\s*([\d.]+)%$/;

function appendStepSummary(label: string, lines: string[]): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath || lines.length === 0) return;
  try {
    const body = [
      `#### PBT generator health: ${label}`,
      '',
      ...lines.map((line) => `- \`${line}\``),
      '',
    ].join('\n');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- summaryPath comes from trusted CI env GITHUB_STEP_SUMMARY (set by GitHub Actions runner), not user input
    appendFileSync(summaryPath, `${body}\n`);
  } catch {
    // El resumen es best-effort: no debe tumbar el test si el step summary falla.
  }
}

export function parseStatisticsLines(lines: string[]): Record<string, number> {
  const distribution: Record<string, number> = {};
  for (const line of lines) {
    const match = LINE_PATTERN.exec(line);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      distribution[match[1].trim()] = Number(match[2]) / 100;
    }
  }
  return distribution;
}

/**
 * Companion generator-health guard (change `ci-pbt-gaps-implementation`, D2):
 * runs `fc.statistics`, logs the table, appends it to the CI step summary when
 * available, and fails when any category is below 15% or above 85%.
 */
export async function assertBalancedGenerator<T>({
  arbitrary,
  classify,
  label,
  minShare = 0.15,
  maxShare = 0.85,
}: {
  arbitrary: fc.Arbitrary<T>;
  classify: (value: T) => string | string[];
  label: string;
  minShare?: number;
  maxShare?: number;
}): Promise<Record<string, number>> {
  const stats = await fc.statistics(arbitrary, classify);
  const lines: string[] = [];
  fc.logStatistics(stats, (line) => lines.push(line));
  for (const line of lines) {
    console.log(`[generator-health:${label}] ${line}`);
  }
  appendStepSummary(label, lines);
  const distribution = parseStatisticsLines(lines);
  const entries = Object.entries(distribution);
  const detail = JSON.stringify(distribution);
  expect(
    entries.length,
    `[generator-health:${label}] distribución vacía; distribution=${detail}`
  ).toBeGreaterThan(0);
  for (const [category, share] of entries) {
    expect(
      share,
      `[generator-health:${label}] category "${category}" share ${(share * 100).toFixed(2)}% is below ${(minShare * 100).toFixed(0)}% (collapse); distribution=${detail}`
    ).toBeGreaterThanOrEqual(minShare - 1e-9);
    expect(
      share,
      `[generator-health:${label}] category "${category}" share ${(share * 100).toFixed(2)}% is above ${(maxShare * 100).toFixed(0)}% (collapse); distribution=${detail}`
    ).toBeLessThanOrEqual(maxShare + 1e-9);
  }
  return distribution;
}

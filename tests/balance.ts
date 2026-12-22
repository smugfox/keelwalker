/**
 * Balance runs, outside the test suite. Build it, then run it with any seeds. Each seed is a mission.
 *
 *   npx vite build --logLevel error --ssr tests/balance.ts --outDir node_modules/.cache/balance
 *   node node_modules/.cache/balance/balance.js normal 1 2 3
 */
import type { Difficulty } from '../src/types';
import { type MissionReport, playMission } from './playMission';

const [difficulty = 'normal', ...seeds] = process.argv.slice(2);

const line = (r: MissionReport): string =>
  [
    `seed ${r.seed}`,
    r.lostTo ? `lost ${r.lostTo}` : r.result,
    `${r.seconds.toFixed(0)} s`,
    `waves ${r.waves.map((w) => `${w.seconds.toFixed(0)}s/-${w.damageTaken.toFixed(0)}/-${w.objectiveLost.toFixed(0)}`).join(' ')}`,
    `damage ${r.damageTaken.toFixed(0)}`,
    `left ${r.playerHealthLeft.toFixed(0)}`,
    `pumphouse ${r.objectiveLeft.toFixed(0)}`,
    `heat ${r.peakHeat.toFixed(0)}, ${r.shutdowns} shutdowns, ${r.flushes} flushes`,
    `step ${r.stepMean.toFixed(3)}/${r.stepP99.toFixed(3)}/${r.stepWorst.toFixed(2)} ms`,
  ].join(' | ');

const guns = (r: MissionReport): string =>
  Object.entries(r.guns)
    .map(([name, g]) => `  ${name}: ${g.shots} shots, ${((100 * g.hits) / Math.max(1, g.shots)).toFixed(0)}% hit, ${g.damage.toFixed(0)} damage`)
    .join('\n');

for (const seed of seeds) {
  const report = await playMission(Number(seed), { difficulty: difficulty as Difficulty });
  process.stdout.write(`${line(report)}\n${process.env['GUNS'] ? `${guns(report)}\n` : ''}`);
}

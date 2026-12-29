'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CONFIG = require('../js/config.js');
const Core = require('../js/core.js');
const Cpu = require('../js/cpu.js');

const MAX_MATCH_TICKS = 10 * 60 * CONFIG.FPS; // 10分 = 36,000刻み

function runCpuMatch(diff0, diff1, seed) {
  const numTypes = (diff0 === 'hard' || diff1 === 'hard')
    ? CONFIG.HARD_TYPES
    : CONFIG.NORMAL_TYPES;

  const match = Core.createMatch({
    seed: seed,
    numTypes: numTypes,
    targetWins: CONFIG.TARGET_WINS,
    countdownTicks: 0
  });

  let cpu0 = Cpu.createCpu(diff0, (seed ^ 0x11111111) >>> 0);
  let cpu1 = Cpu.createCpu(diff1, (seed ^ 0x22222222) >>> 0);
  let lastRound = match.round;

  while (match.phase !== 'matchOver' && match.totalTicks < MAX_MATCH_TICKS) {
    if (match.round !== lastRound) {
      lastRound = match.round;
      cpu0 = Cpu.createCpu(diff0, (seed ^ (lastRound * 0x13579BDF)) >>> 0);
      cpu1 = Cpu.createCpu(diff1, (seed ^ (lastRound * 0x2468ACE1)) >>> 0);
    }

    let in0 = null;
    let in1 = null;
    if (match.phase === 'playing') {
      in0 = Cpu.stepCpu(cpu0, match.boards[0]);
      in1 = Cpu.stepCpu(cpu1, match.boards[1]);
    }
    Core.stepMatch(match, in0, in1);
  }

  return {
    finished: match.phase === 'matchOver',
    winner: match.matchWinner,
    wins: match.wins.slice(),
    ticks: match.totalTicks,
    seconds: match.totalTicks / CONFIG.FPS,
    maxThinkMs: Math.max(cpu0.maxThinkMs, cpu1.maxThinkMs)
  };
}

function runSeries(diff0, diff1, count, baseSeed) {
  let wins0 = 0;
  let wins1 = 0;
  let unfinished = 0;
  let maxTicks = 0;
  let sumTicks = 0;
  let maxThinkMs = 0;
  let errors = 0;

  for (let i = 0; i < count; i++) {
    try {
      const res = runCpuMatch(diff0, diff1, baseSeed + i * 97);
      if (!res.finished) {
        unfinished++;
      } else if (res.winner === 0) {
        wins0++;
      } else if (res.winner === 1) {
        wins1++;
      }
      if (res.ticks > maxTicks) maxTicks = res.ticks;
      sumTicks += res.ticks;
      if (res.maxThinkMs > maxThinkMs) maxThinkMs = res.maxThinkMs;
    } catch (err) {
      errors++;
      throw err;
    }
  }

  return {
    wins0,
    wins1,
    unfinished,
    maxTicks,
    maxSeconds: maxTicks / CONFIG.FPS,
    avgSeconds: (sumTicks / count) / CONFIG.FPS,
    maxThinkMs,
    errors
  };
}

// =====================================================================
// 8章 7・8・9: CPU自動対戦（300試合）
// =====================================================================
test('8-7,8-8,8-9: CPU自動対戦 300試合（勝率・10分以内決着・エラー0件）', () => {
  // 7. 「つよい」対「やさしい」100試合で90勝以上
  const hardVsEasy = runSeries('hard', 'easy', 100, 10001);
  console.log(
    `[8-7 つよい vs やさしい] ${hardVsEasy.wins0}勝-${hardVsEasy.wins1}敗 ` +
    `(未決着:${hardVsEasy.unfinished}, 最長:${hardVsEasy.maxSeconds.toFixed(1)}秒, 平均:${hardVsEasy.avgSeconds.toFixed(1)}秒, 最大思考:${hardVsEasy.maxThinkMs.toFixed(2)}ms)`
  );

  // 8. 「ふつう」対「やさしい」100試合で75勝以上
  const normalVsEasy = runSeries('normal', 'easy', 100, 20001);
  console.log(
    `[8-8 ふつう vs やさしい] ${normalVsEasy.wins0}勝-${normalVsEasy.wins1}敗 ` +
    `(未決着:${normalVsEasy.unfinished}, 最長:${normalVsEasy.maxSeconds.toFixed(1)}秒, 平均:${normalVsEasy.avgSeconds.toFixed(1)}秒, 最大思考:${normalVsEasy.maxThinkMs.toFixed(2)}ms)`
  );

  // 9追加. 「つよい」対「ふつう」100試合（計300試合）
  const hardVsNormal = runSeries('hard', 'normal', 100, 30001);
  console.log(
    `[8-9 つよい vs ふつう] ${hardVsNormal.wins0}勝-${hardVsNormal.wins1}敗 ` +
    `(未決着:${hardVsNormal.unfinished}, 最長:${hardVsNormal.maxSeconds.toFixed(1)}秒, 平均:${hardVsNormal.avgSeconds.toFixed(1)}秒, 最大思考:${hardVsNormal.maxThinkMs.toFixed(2)}ms)`
  );

  const totalUnfinished = hardVsEasy.unfinished + normalVsEasy.unfinished + hardVsNormal.unfinished;
  const totalErrors = hardVsEasy.errors + normalVsEasy.errors + hardVsNormal.errors;
  const overallMaxSec = Math.max(hardVsEasy.maxSeconds, normalVsEasy.maxSeconds, hardVsNormal.maxSeconds);

  console.log(
    `[8-9 合計300試合] 未決着:${totalUnfinished}, 最長時間:${overallMaxSec.toFixed(1)}秒 (上限600秒), エラー:${totalErrors}件`
  );

  assert.ok(hardVsEasy.wins0 >= 90, `つよい vs やさしい: ${hardVsEasy.wins0}勝 (90勝以上必要)`);
  assert.ok(normalVsEasy.wins0 >= 75, `ふつう vs やさしい: ${normalVsEasy.wins0}勝 (75勝以上必要)`);
  assert.equal(totalUnfinished, 0, `300試合すべて10分以内に決着すること (未決着=${totalUnfinished})`);
  assert.ok(overallMaxSec <= 600, `最長時間 ${overallMaxSec.toFixed(1)}秒 <= 600秒`);
  assert.equal(totalErrors, 0, 'エラー0件');
});

import { onboard, startWorkout, restGuideOff, choosePt, begin, focusPhase, runUntil, ptMenu, ptPause, freshStorage } from './lib.mjs';
import { cycleA, cycleB, row } from './zzprobe-lib.mjs';

const readStage = (page) => page.evaluate(() => ({
  kg: document.querySelector('#stage-in-weight')?.value, reps: document.querySelector('#stage-in-count')?.value,
}));
const readPt = (page) => page.evaluate(() => {
  const f = document.getElementById('focus');
  return {
    phase: f.hidden ? null : f.dataset.phase, paused: f.dataset.paused,
    what: f.querySelector('.focus-what')?.textContent || null,
    num: (f.querySelector('#focus-num') || f.querySelector('#focus-rest-time'))?.textContent || null,
    go: f.querySelector('.focus-go')?.textContent || null,
  };
});

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await startWorkout(page);
  // 친 채로 떠나기
  await page.locator('#stage-in-count').click();
  await page.clock.runFor(50);
  await page.keyboard.type('14');
  let before = { kg: (await readStage(page)).kg, reps: '14' };
  await cycleA(page, 0);
  let a = await readStage(page);
  row('stage typed, not committed (A)', before, a, a);
  await page.locator('#stage-in-count').click();
  await page.clock.runFor(50);
  await page.keyboard.type('15');
  before = { kg: before.kg, reps: '15' };
  await cycleB(page, 0);
  let b = await readStage(page);
  row('stage typed, not committed (B)', before, b, b);
  return;

  // PT — 워밍업 2번째, 손으로 멈춤
  await freshStorage(page, url);
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, ['prep', 'warm', 'count']);
  if (await focusPhase(page) === 'prep') await ptMenu(page, '몸 풀기 건너뛰기');
  await runUntil(page, ['warm']);
  // 첫 워밍업을 끝까지 → 쉬는 중
  for (let i = 0; i < 200; i += 1) {
    const r = await readPt(page);
    if (r.what && /워밍업 2\/2/.test(r.what)) break;
    await page.clock.runFor(1000);
  }
  before = await readPt(page);
  await cycleB(page, 0);
  b = await readPt(page);
  row('PT warm-up 2 of 2 (B)', before, b, b);
  if (await page.locator('#focus .focus-go', { hasText: '계속' }).count()) await page.locator('#focus .focus-go').click();
  await runUntil(page, ['count'], { maxMs: 200000 });
  for (let i = 0; i < 60; i += 1) {
    const r = await readPt(page);
    if (r.num && /^\d+$/.test(r.num) && Number(r.num) >= 3) break;
    await page.clock.runFor(500);
  }
  await ptPause(page);
  before = await readPt(page);
  await cycleA(page, 0);
  let a2 = await readPt(page);
  await cycleB(page, 0);
  b = await readPt(page);
  row('PT count paused by hand', before, a2, b);
}

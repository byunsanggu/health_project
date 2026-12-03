import { onboard, startWorkout, restGuideOff, choosePt, begin, focusPhase, runUntil, ptMenu, freshStorage, doneSet, stageMenu } from './lib.mjs';
import { cycleA, cycleB, row } from './zzprobe-lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await startWorkout(page);
  await doneSet(page);
  // 쉬는 중 쉬는 시간 시트 열기
  await page.locator('#solo-stage .stage-clock').click();
  await page.waitForSelector('dialog[open]');
  const title = async () => page.evaluate(() => document.querySelectorAll('dialog[open]').length);
  let before = await title();
  await cycleA(page, 0);
  let a = await title();
  await cycleB(page, 0);
  let b = await title();
  row('rest settings sheet open (solo)', before, a, b);

  await freshStorage(page, url);
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, ['prep', 'warm', 'count']);
  if (await focusPhase(page) === 'prep') await ptMenu(page, '몸 풀기 건너뛰기');
  await runUntil(page, ['warm', 'count']);
  if (await focusPhase(page) === 'warm') await ptMenu(page, '워밍업 건너뛰기');
  await runUntil(page, ['rest'], { maxMs: 300000 });
  await ptMenu(page, '세트 고치기');
  const open = () => page.evaluate(() => Boolean(document.querySelector('#focus .pt-sets, #focus .focus-sets')));
  before = await open();
  await cycleA(page, 0);
  a = await open();
  await cycleB(page, 0);
  b = await open();
  row('PT set editor open during rest', before, a, b);
}

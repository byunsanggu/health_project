import { onboard, restGuideOff, choosePt, begin, focusPhase, runUntil, ptMenu, ptPause } from './lib.mjs';
import { cycleA, cycleB, row, report } from './zzprobe-lib.mjs';

const read = (page) => page.evaluate(() => {
  const f = document.getElementById('focus');
  return {
    phase: f.hidden ? null : f.dataset.phase, paused: f.dataset.paused,
    name: f.querySelector('.focus-name, h2')?.textContent || null,
    what: f.querySelector('.focus-what')?.textContent || null,
    num: (f.querySelector('#focus-num') || f.querySelector('#focus-rest-time') || f.querySelector('#focus-prep-left'))?.textContent || null,
    go: f.querySelector('.focus-go')?.textContent || null,
  };
});

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  const rows = [];
  // prep 진행 중
  await runUntil(page, ['prep', 'warm', 'count']);
  if (await focusPhase(page) === 'prep') {
    await page.locator('#focus .focus-go').click(); // 지금 시작 / 다음 동작
    await page.clock.runFor(1500);
    await page.locator('#focus .focus-go').click(); // 다음 동작
    await page.clock.runFor(1500);
    let before = await read(page);
    await cycleA(page, 0);
    let a = await read(page);
    await cycleB(page, 0);
    let b = await read(page);
    rows.push(row('PT prep progress', before, a, b));
    await shot('pt-prep-B');
    if (await focusPhase(page) === null) { await begin(page); }
    if (b.paused === '1' || await focusPhase(page) === 'paused') { await page.locator('#focus .focus-go').click().catch(() => {}); }
    if (await focusPhase(page) === 'prep') await ptMenu(page, '몸 풀기 건너뛰기');
  }
  await runUntil(page, ['warm', 'count']);
  if (await focusPhase(page) === 'warm') {
    await page.clock.runFor(8000);
    let before = await read(page);
    await cycleA(page, 0);
    let a = await read(page);
    await cycleB(page, 0);
    let b = await read(page);
    rows.push(row('PT warm-up', before, a, b));
    await shot('pt-warm-B');
    if (await focusPhase(page) === null) await begin(page);
    if (await page.locator('#focus .focus-go', { hasText: '계속' }).count()) await page.locator('#focus .focus-go').click();
    if (await focusPhase(page) === 'warm') await ptMenu(page, '워밍업 건너뛰기');
  }
  await runUntil(page, ['count']);
  // 세기 3개쯤까지
  for (let i = 0; i < 60; i += 1) {
    const r = await read(page);
    if (r.num && /^\d+$/.test(r.num) && Number(r.num) >= 3) break;
    await page.clock.runFor(500);
  }
  let before = await read(page);
  await cycleA(page, 0);
  let a = await read(page);
  rows.push(row('PT count (A only, resumes by design)', before, a, a));
  // B: 세는 중에 재시작
  for (let i = 0; i < 60; i += 1) {
    const r = await read(page);
    if (r.num && /^\d+$/.test(r.num) && Number(r.num) >= 4) break;
    await page.clock.runFor(500);
  }
  before = await read(page);
  await cycleB(page, 0);
  let b = await read(page);
  rows.push(row('PT count (B)', before, b, b));
  await shot('pt-count-B');
  // 휴식 +30
  if (await focusPhase(page) === null) await begin(page);
  if (await page.locator('#focus .focus-go', { hasText: '계속' }).count()) await page.locator('#focus .focus-go').click();
  console.log('after B state', JSON.stringify(await read(page)));
  if (await page.locator('#focus .focus-go-now').count()) await page.locator('#focus .focus-go-now').click();
  await runUntil(page, ['rest'], { maxMs: 400000 });
  await page.locator('#focus .rest-more').click();
  before = await read(page);
  await cycleA(page, 0);
  a = await read(page);
  await cycleB(page, 0);
  b = await read(page);
  rows.push(row('PT rest (+30)', before, a, b));
  await shot('pt-rest-B');
  // 손으로 멈춘 상태
  if (await focusPhase(page) === null) await begin(page);
}

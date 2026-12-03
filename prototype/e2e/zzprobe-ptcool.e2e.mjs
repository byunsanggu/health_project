import { adjustToday, begin, choosePt, focusPhase, onboard, runUntil, skipPrep, skipWarm, ptGo, restGuideOff } from './lib.mjs';
import { cycleA, cycleB, row } from './zzprobe-lib.mjs';

const read = (page) => page.evaluate(() => ({
  head: document.querySelector('.session-head h2')?.textContent || null,
  label: document.querySelector('.pt-cool .label')?.textContent || null,
  name: document.querySelector('.pt-cool-name')?.textContent || null,
  left: document.querySelector('#pt-cool-left')?.textContent || null,
}));

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await adjustToday(page);
  await page.locator('dialog .segmented button', { hasText: '20분' }).click();
  await page.locator('dialog .modal-close').click();
  await choosePt(page);
  await begin(page);
  for (let guard = 0; guard < 80; guard += 1) {
    const phase = await runUntil(page, ['prep', 'warm', 'count', 'rest', 'cool'], { maxMs: 400000 });
    if (phase === 'cool') break;
    if (phase === 'prep') await skipPrep(page);
    else if (phase === 'warm') await skipWarm(page);
    else if (phase === 'rest') await ptGo(page, '시작');
    else {
      for (let i = 0; i < 120 && !/^\d+$/.test(await page.locator('#focus-num').textContent().catch(() => '')); i += 1) await page.clock.runFor(500);
      await ptGo(page, '세트 완료');
    }
  }
  for (let i = 0; i < 70; i += 1) { await page.clock.runFor(1000); if ((await read(page)).name && (await read(page)).name !== (await read(page)).name) break; }
  const before = await read(page);
  await cycleA(page, 0);
  const a = await read(page);
  await cycleB(page, 0);
  const b = await read(page);
  row('PT cool-down stretch', before, a, b);
  await shot('ptcool-B');
}

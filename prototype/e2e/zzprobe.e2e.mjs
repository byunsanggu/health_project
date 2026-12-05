// 임시 확인용 — 지울 것
import { begin, check, choosePt, onboard, runUntil, skipPrep, skipWarm, focusPhase, ptDetail } from './lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep');
  await skipPrep(page);
  const ph = await runUntil(page, ['warm', 'count']);
  console.log('first phase', ph, await page.evaluate(() => document.querySelector('#focus .focus-first-hint')?.textContent || 'no hint'));
  await shot('first');
  await ptDetail(page);
  await shot('first-detail');
  console.log('detail', await page.evaluate(() => [...document.querySelectorAll('#focus .focus-detail > *')].map((n) => n.className + ':' + n.textContent.slice(0, 40))));
  if (ph === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  const say = () => page.evaluate(() => document.getElementById('focus-say')?.textContent || '');
  const what = () => page.evaluate(() => document.querySelector('#focus .focus-what')?.textContent || '');
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(800);
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(800);
  console.log('C', await what(), '|', (await say()).slice(0, 40));
  await page.locator('#focus .focus-sets-open').click();
  console.log('chips', await page.evaluate(() => [...document.querySelectorAll('#focus .pt-sets .pt-set-chip b')].map((n) => n.textContent)));
  await shot('sets');
  await page.locator('#focus .focus-back').click();
  await page.clock.runFor(300);
  console.log('after back', await focusPhase(page), await page.locator('.start-cta').textContent().catch(() => 'no cta'), await page.locator('#screen .set-box').count());
  await shot('list');
  check(true, '');
}

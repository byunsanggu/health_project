// 임시 확인용 — 지울 것
import { begin, check, choosePt, onboard, runUntil, skipPrep, skipWarm } from './lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep');
  await skipPrep(page);
  if (await runUntil(page, ['warm', 'count']) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  const say = () => page.evaluate(() => document.getElementById('focus-say')?.textContent || '');
  const what = () => page.evaluate(() => document.querySelector('#focus .focus-what')?.textContent || '');
  console.log('A', await what());
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(800);
  console.log('B', await what(), '|', await say());
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(800);
  console.log('C', await what(), '|', await say());
  await shot('focus');
  if (await page.locator('#focus .focus-back').count()) {
    await page.locator('#focus .focus-back').click();
    await page.clock.runFor(300);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#screen .set-box .set-no')].map((n) => n.textContent));
    const bubble = await page.evaluate(() => document.getElementById('coach-say')?.textContent || '');
    console.log('D rows', JSON.stringify(rows), '| bubble', bubble);
    await shot('classic');
  }
  check(true, '');
}

import { onboard, startWorkout, doneSet } from './lib.mjs';
import { cycleA, cycleB, row, report } from './zzprobe-lib.mjs';

const read = (page) => page.evaluate(() => ({
  lift: document.querySelector('.stage-name')?.textContent,
  set: document.querySelector('.stage-set-label')?.textContent,
  kg: document.querySelector('#stage-in-weight')?.value,
  reps: document.querySelector('#stage-in-count')?.value,
  rest: document.querySelector('#rest-remaining')?.textContent || null,
}));

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await startWorkout(page);
  const rows = [];
  // 1) 첫 세트 전에 − / +
  await page.locator('#solo-stage .stage-in-reps').locator('xpath=ancestor::span[contains(@class,"pt-num")]').locator('.pt-num-step').last().click().catch(() => {});
  await page.locator('#solo-stage .stage-tile').nth(1).locator('.pt-num-step').last().click();
  await page.locator('#solo-stage .stage-tile').nth(1).locator('.pt-num-step').last().click();
  await page.locator('#solo-stage .stage-tile').nth(0).locator('.pt-num-step').last().click();
  let before = await read(page);
  await cycleA(page);
  let a = await read(page);
  await cycleB(page);
  let b = await read(page);
  rows.push(row('stage draft (set 1)', before, a, b));
  await shot('strength-after-B');
  // 2) 한 세트 하고 쉬는 중 +30초
  await doneSet(page);
  await page.locator('#solo-stage .stage-adjust', { hasText: '+30초' }).click();
  before = await read(page);
  await cycleA(page, 0);
  a = await read(page);
  await cycleB(page, 0);
  b = await read(page);
  rows.push(row('rest timer after set 1 (+30)', before, a, b));
  // 3) 2세트 draft
  if (await page.locator('#solo-stage .rest-now').count()) await page.locator('#solo-stage .rest-now').click();
  await page.locator('#solo-stage .stage-tile').nth(1).locator('.pt-num-step').first().click();
  before = await read(page);
  await cycleA(page);
  a = await read(page);
  await cycleB(page);
  b = await read(page);
  rows.push(row('stage draft (set 2)', before, a, b));
  report(rows);
}

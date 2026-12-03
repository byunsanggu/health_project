import { onboard, todayDetail } from './lib.mjs';
import { cycleA, cycleB, row } from './zzprobe-lib.mjs';

const read = (page) => page.evaluate(() => ({
  name: document.querySelector('.cardio-head b')?.textContent || null,
  picked: [...document.querySelectorAll('.cardio-head ~ .chip-row .pick[aria-pressed="true"]')].map((b) => b.textContent),
}));

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await todayDetail(page);
  await page.locator('.extras-toggle').click();
  await page.locator('.cardio-row:not(.blocked)').first().click();
  await page.locator('.chip-row .pick', { hasText: '45분' }).click();
  await page.locator('.cardio-head ~ .chip-row').nth(1).locator('.pick').last().click();
  const before = await read(page);
  await cycleA(page, 0);
  const a = await read(page);
  await cycleB(page, 0);
  const b = await read(page);
  row('cardio draft', before, a, b);
  await shot('cardio-B');
}

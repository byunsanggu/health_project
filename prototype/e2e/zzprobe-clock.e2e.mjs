export default async function ({ page, url }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await page.clock.pauseAt(new Date('2026-10-22T18:05:00+09:00'));
  const a = await page.evaluate(() => Date.now());
  await new Promise((r) => setTimeout(r, 1500));
  const b = await page.evaluate(() => Date.now());
  await page.reload();
  const c = await page.evaluate(() => Date.now());
  await page.clock.runFor(1000);
  const d = await page.evaluate(() => Date.now());
  console.log('CLOCK', a, b - a, c - a, d - a);
}

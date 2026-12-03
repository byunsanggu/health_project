import { choosePt, onboard, restGuideOff, setVisible } from './lib.mjs';
import { cycleB, row } from './zzprobe-lib.mjs';
const KEY = 'volume-coach.proto.state';
async function seed(page) {
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.settings.promise = [0, 1, 3, 4].map((weekday) => ({ weekday, minutes: 19 * 60 }));
    localStorage.setItem(key, JSON.stringify(saved));
  }, KEY);
}
const stored = (page) => page.evaluate((key) => Math.round((JSON.parse(localStorage.getItem(key)).settings.fiveMin || {}).activeMs / 1000), KEY);
export default async function ({ page, url }) {
  await page.clock.install({ time: new Date('2026-10-22T19:30:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await choosePt(page);
  await seed(page);
  await page.reload();
  await page.waitForSelector('.start-dock .five-min');
  await page.locator('.start-dock .five-min').click();
  for (let i = 0; i < 60; i += 1) await page.clock.runFor(2000);
  const savedBefore = await stored(page);
  await setVisible(page, false);
  await cycleB(page, 0);
  const after = await stored(page);
  row('5분만 하기 active seconds (~120 moved)', 120, savedBefore, after);
}

import { onboard, pickCircuitFormat, todayDetail } from './lib.mjs';
import { cycleA, cycleB, row } from './zzprobe-lib.mjs';

const phase = (page) => page.evaluate(() => document.getElementById('focus').dataset.phase);
const read = (page) => page.evaluate(() => {
  const f = document.getElementById('focus');
  return {
    phase: f.hidden ? null : f.dataset.phase, paused: f.dataset.paused,
    kicker: f.querySelector('.focus-kicker')?.textContent || null,
    badge: f.querySelector('.focus-badge')?.textContent || null,
    reps: f.querySelector('.circuit-reps-num')?.textContent || null,
    clock: f.querySelector('#circuit-clock')?.textContent || null,
  };
});

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-24T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { days: 4 });
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await pickCircuitFormat(page, '시간 안에 최대한');
  const minutes = Number(((await page.locator('.circuit-format').textContent()) || '').match(/(\d+)분/)[1]);
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  for (let guard = 0; guard < 6 && await phase(page) !== 'circuit-ready'; guard += 1) {
    await page.waitForSelector('#focus[data-phase="circuit-ready"], #focus[data-phase="circuit-strength"], #focus[data-phase="circuit-setup"], #focus[data-phase="circuit-practice"]');
    const now = await phase(page);
    if (now === 'circuit-strength') await page.locator('.circuit-skip').click();
    else if (now === 'circuit-setup') {
      const before = await page.evaluate(() => document.getElementById('focus').innerText.slice(0, 300));
      await cycleB(page, 0);
      const after = await page.evaluate(() => document.getElementById('focus').innerText.slice(0, 300));
      row('circuit setup', before, after, after);
      if (await page.locator('#focus .focus-go', { hasText: '계속' }).count()) await page.locator('#focus .focus-go').click();
      await page.locator('.circuit-setup-done').click();
    }
    else if (now === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  }
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  await page.locator('.circuit-round').click();
  await page.locator('.circuit-round').click();
  await page.clock.fastForward((minutes * 60 - 100) * 1000);
  await page.clock.runFor(500);
  await page.locator('.circuit-reps-more').click();
  await page.locator('.circuit-reps-more').click();
  await page.locator('.circuit-reps-more').click();
  let before = await read(page);
  await cycleA(page, 0);
  let a = await read(page);
  await cycleB(page, 0);
  let b = await read(page);
  row('circuit AMRAP rounds + reps', before, a, b);
  await shot('circuit-B');
}

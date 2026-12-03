// 임시 재현 도구 — 끝나면 지운다
import { setVisible } from './lib.mjs';

export async function cycleA(page, ms = 4000) {
  await setVisible(page, false);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await page.clock.runFor(ms);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await setVisible(page, true);
  await page.clock.runFor(300);
}

export async function cycleB(page, ms = 4000) {
  await page.clock.runFor(ms);
  await page.reload();
  await page.waitForFunction(() => document.readyState === 'complete' && (document.getElementById('screen').childElementCount > 0 || !document.getElementById('focus').hidden));
  await page.clock.runFor(300);
}

export function row(name, before, a, b) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const r0 = { name, before, a, b, A: same(before, a) ? 'kept' : 'RESET', B: same(before, b) ? 'kept' : 'RESET' };
  report([r0]);
  return r0;
}

export function report(rows) {
  for (const r of rows) console.log(`PROBE | ${r.name} | A ${r.A}: ${JSON.stringify(r.before)} -> ${JSON.stringify(r.a)} | B ${r.B}: ${JSON.stringify(r.before)} -> ${JSON.stringify(r.b)}`);
}

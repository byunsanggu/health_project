import { onboard, begin, todayDetail, check, doneSet, skipRest, stageMenu } from './lib.mjs';
import { cycleA, cycleB, row } from './zzprobe-lib.mjs';

async function plankFirst(page) {
  await todayDetail(page);
  await page.locator('.list-edit').click();
  await page.locator('.head-actions .demo-open', { hasText: '종목 추가' }).click();
  await page.locator('dialog input[type=search]').fill('플랭크');
  await page.locator('dialog .add-lift-row', { hasText: /^플랭크/ }).first().click();
  if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  const r = page.locator('.plan-row', { has: page.locator('.name', { hasText: /^플랭크/ }) }).first();
  await r.locator('.row-menu').click();
  await page.locator('dialog .menu-row', { hasText: /맨 앞으로|이것부터 하기/ }).click();
}

const readWarm = (page) => page.evaluate(() => ({
  meta: document.querySelector('.warm-count')?.textContent || null,
  now: document.querySelector('.stretch-now-head b')?.textContent || null,
  left: document.querySelector('#stretch-left')?.textContent || null,
}));
const readHold = (page) => page.evaluate(() => ({
  set: document.querySelector('.stage-set-label')?.textContent || null,
  count: document.querySelector('#count-now')?.textContent || null,
  reps: document.querySelector('#stage-in-count')?.value || null,
}));

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { level: '초보', sex: '여성' });
  await plankFirst(page);
  await begin(page);
  // 몸 풀기 카드
  await page.locator('.warm-next').click();
  await page.clock.runFor(5000);
  let before = await readWarm(page);
  await cycleA(page, 0);
  let a = await readWarm(page);
  await cycleB(page, 0);
  let b = await readWarm(page);
  row('solo warm-up (mobility) progress', before, a, b);
  await page.locator('.warm-skip').click();
  // 버티기
  await page.locator('.hold-start').click();
  await page.clock.runFor(3000 + 7000);
  before = await readHold(page);
  await cycleA(page, 0);
  a = await readHold(page);
  row('solo hold mid-count (A)', before, a, a);
  before = await readHold(page);
  await cycleB(page, 0);
  b = await readHold(page);
  row('solo hold mid-count (B)', before, b, b);
  await shot('hold-B');
}

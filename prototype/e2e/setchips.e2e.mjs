// 세트 띠가 곧 세트 고치는 곳(PT · 혼자) — "운동 중 세트 바꾸기도 없어짐"
//   · 끝낸 · 지금 · 남은 칸을 누르면 그 세트가 골라진 채로 세트 고치기(PT는 세트 고치기 칸, 혼자는 자세히의 세트 표 그 줄)
//   · 띠 끝의 작은 "＋"는 한 세트 더(띠 · 세트 수가 같이 바뀐다), 한 세트 덜은 세트 고치기 안의 "− 세트"(남은 세트만)
//   · 자세히에는 "세트 고치기 · 한 세트 더 · 덜" 단추가 없다 — 같은 일을 두 곳에 두지 않는다
//   · 세는 동안에는 칸만 보인다("＋"도 없다). 다음 운동으로 가는 휴식에는 방금 운동의 세트 칸이 자세히에 있고, 눌러 고친다
//   · 여섯 칸 + "＋"도 360px 한 줄에 들어가거나, 넘치면 옆으로 밀리고 지금 칸이 보인다
import { begin, check, choosePt, doneSet, freshStorage, onboard, ptDetail, ptGo, restGuideOff, runUntil, setChips, skipPrep, skipWarm, startWorkout, threeShots } from './lib.mjs';

const reps = async (page) => {
  const text = await page.locator('#focus-num').textContent().catch(() => '');
  return /^\d+$/.test(text) ? Number(text) : 0;
};
const picked = (page) => page.evaluate(() => (document.querySelector('#focus .pt-sets .pt-set-chip.picked b') || {}).textContent || '');

async function pt(page, url, shot) {
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { days: 4 });
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep');
  await skipPrep(page);
  if (await runUntil(page, ['warm', 'count']) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }

  // 세트 준비 — 칸은 모두 누를 수 있고 끝에 "＋". 자세히에는 세트 고치기 단추가 없다
  const strip0 = await setChips(page);
  check(strip0.states === 'now next next', '처음 세트 띠: ' + JSON.stringify(strip0));
  check(await page.locator('#focus .set-chips button.set-chip').count() === 3 && await page.locator('#focus .set-chips .set-chip-add').count() === 1, '칸이 다 눌리지 않거나 "＋"가 없습니다');
  await ptDetail(page);
  check(await page.locator('#focus .focus-detail .focus-sets-open').count() === 0, '자세히에 "세트 고치기" 단추가 남아 있습니다');
  await threeShots(page, shot, 'pt-1-strip-plus');

  // 남은 칸(2세트)을 누르면 2세트 계획 고치기
  await page.locator('#focus .set-chips button.set-chip.next').first().click();
  await page.locator('#focus .pt-sets').waitFor();
  check((await picked(page)).startsWith('2세트'), '남은 칸을 눌렀는데 2세트가 골라지지 않았습니다: ' + await picked(page));
  check((await page.locator('#focus .pt-sets .focus-fix-row .pt-sets-label').textContent()).startsWith('목표'), '남은 세트인데 계획(목표) 고치기가 아닙니다');
  await threeShots(page, shot, 'pt-2-next-editor');
  // 고치는 동안에도 띠의 칸으로 고를 세트를 바꾼다
  await page.locator('#focus .set-chips button.set-chip.now').click();
  check((await picked(page)).startsWith('1세트'), '지금 칸을 눌렀는데 1세트가 골라지지 않았습니다: ' + await picked(page));
  await page.locator('#focus .pt-sets .focus-fix', { hasText: '확인' }).click();

  // "＋" — 한 세트 더(띠 · 세트 수), 세트 고치기는 열지 않는다
  await page.locator('#focus .set-chips .set-chip-add').click();
  const strip1 = await setChips(page);
  check(strip1.total === 4 && strip1.states === 'now next next next' && strip1.label === '1세트 / 4세트', '"＋" 뒤 세트 띠: ' + JSON.stringify(strip1));
  check((await page.locator('#focus .focus-what-head').first().textContent()).startsWith('1세트 / 4세트'), '"＋" 뒤 세트 수(화면 읽기 줄)가 안 바뀌었습니다');
  check(await page.locator('#focus .pt-sets').count() === 0, '"＋"를 눌렀는데 세트 고치기가 열렸습니다');
  // 한 세트 덜 — 마지막 남은 칸을 눌러 세트 고치기의 "− 세트"
  await page.locator('#focus .set-chips button.set-chip.next').last().click();
  await page.locator('#focus .pt-sets .pt-sets-btn.minus').click();
  check((await setChips(page)).total === 3, '"− 세트" 뒤 세트 띠: ' + JSON.stringify(await setChips(page)));
  await page.locator('#focus .pt-sets .focus-fix', { hasText: '확인' }).click();

  // 세는 동안에는 칸만 — 누를 칸도 "＋"도 없다
  for (let i = 0; i < 240 && await reps(page) < 1; i += 1) await page.clock.runFor(500);
  check(await page.locator('#focus .set-chips button').count() === 0, '세는 중인데 띠에 누를 것이 있습니다');
  await runUntil(page, 'rest', { maxMs: 180000, stepMs: 1000 });
  await page.clock.runFor(300);

  // 쉬는 동안 — 끝낸 칸을 누르면 1세트 기록 고치기. 자세히에 세트 고치기 단추는 없다
  await page.locator('#focus .set-chips button.set-chip.done').click();
  check((await picked(page)).startsWith('1세트 ✓'), '끝낸 칸을 눌렀는데 1세트 기록 고치기가 아닙니다: ' + await picked(page));
  // 남은 세트를 다 빼서 이 운동은 여기까지 — 다음 운동으로 가는 휴식
  for (let i = 0; i < 3 && !(await page.locator('#focus .pt-sets .pt-sets-btn.minus').isDisabled()); i += 1) {
    await page.locator('#focus .pt-sets .pt-sets-btn.minus').click();
  }
  await page.locator('#focus .pt-sets .focus-fix', { hasText: '확인' }).click();
  await page.clock.runFor(1500);
  check(await page.locator('#focus .focus-detail .focus-sets-open').count() === 0, '쉬는 동안 자세히에 "세트 고치기" 단추가 있습니다');
  // 위 띠는 다음 운동 것(＋ 포함), 방금 운동의 세트 칸은 자세히에 — 눌러서 그 운동 세트 고치기(한 세트 더도 그 안에)
  const finished = page.locator('#focus .focus-detail .focus-set-chips');
  check(await finished.count() === 1, '다음 운동으로 가는 휴식에 방금 운동의 세트 칸이 없습니다');
  check(await page.locator('#focus .set-chips .set-chip-add').count() === 1, '다음 운동 세트 띠에 "＋"가 없습니다');
  const finishedName = (await finished.getAttribute('aria-label')).replace(/ 세트$/, '');
  await finished.locator('.focus-set-chip').first().click();
  check((await page.locator('#focus .pt-sets').getAttribute('aria-label')).startsWith(finishedName), '방금 운동의 세트 칸을 눌렀는데 그 운동 세트 고치기가 아닙니다');
  check(await page.locator('#focus .pt-sets .pt-sets-btn.plus').count() === 1, '방금 운동 세트 고치기에 "+ 세트"가 없습니다');
  await page.locator('#focus .pt-sets .focus-fix', { hasText: '확인' }).click();
  await ptGo(page, '다음 운동 시작');
}

async function solo(page, url, shot) {
  await freshStorage(page, url);
  await page.goto(url);
  await onboard(page);
  await startWorkout(page);
  const strip0 = await setChips(page, '#solo-stage');
  const n = strip0.total;
  check(await page.locator('#solo-stage .set-chips button.set-chip').count() === n && await page.locator('#solo-stage .set-chips .set-chip-add').count() === 1,
    '혼자 띠: 칸이 다 눌리지 않거나 "＋"가 없습니다');
  await threeShots(page, shot, 'solo-1-strip-plus');

  // 남은 칸(2세트)을 누르면 자세히의 세트 표 2세트 줄 — 지금 세트는 그대로
  await page.locator('#solo-stage .set-chips button.set-chip.next').first().click();
  check(await page.locator('#solo-stage .detail-toggle').getAttribute('aria-expanded') === 'true', '남은 칸을 눌렀는데 세트 표가 안 열립니다');
  check(await page.locator('#solo-stage .set-strip .set-box.picked').count() === 1 && await page.locator('#solo-stage .set-strip .set-box.picked[data-set="1"]').count() === 1,
    '남은 칸을 눌렀는데 2세트 줄로 가지 않았습니다');
  check((await setChips(page, '#solo-stage')).states === strip0.states, '남은 칸을 눌렀더니 지금 세트가 바뀌었습니다');
  await threeShots(page, shot, 'solo-2-next-editor');
  // 지금 칸 → 1세트 줄(짚은 줄은 하나)
  await page.locator('#solo-stage .set-chips button.set-chip.now').click();
  check(await page.locator('#solo-stage .set-strip .set-box.picked').count() === 1 && await page.locator('#solo-stage .set-strip .set-box.picked[data-set="0"]').count() === 1,
    '지금 칸을 눌렀는데 1세트 줄이 아닙니다');
  await page.locator('#solo-stage .detail-toggle').click();

  // "＋" — 띠 · 세트 표가 같이 하나 는다. "− 세트"(세트 표)로 하나 준다
  await page.locator('#solo-stage .set-chips .set-chip-add').click();
  check((await setChips(page, '#solo-stage')).total === n + 1, '"＋" 뒤 혼자 띠: ' + JSON.stringify(await setChips(page, '#solo-stage')));
  check((await page.locator('#solo-stage .stage-set-label').textContent()).includes('/ ' + (n + 1) + '세트'), '"＋" 뒤 세트 수 줄: ' + await page.locator('#solo-stage .stage-set-label').textContent());
  await page.locator('#solo-stage .detail-toggle').click();
  await page.locator('#solo-stage .set-strip .set-add.minus', { hasText: '− 세트' }).click();
  check((await setChips(page, '#solo-stage')).total === n, '"− 세트" 뒤 혼자 띠: ' + JSON.stringify(await setChips(page, '#solo-stage')));
  await page.locator('#solo-stage .detail-toggle').click();

  // 여섯 칸 + "＋" — 360에서 한 줄에 들어가거나, 넘치면 옆으로 밀리고 지금 칸이 보인다
  for (let i = n; i < 6; i += 1) await page.locator('#solo-stage .set-chips .set-chip-add').click();
  await doneSet(page);
  await doneSet(page);
  await doneSet(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(100);
  const fit = await page.evaluate(() => {
    const row = document.querySelector('#solo-stage .set-chips');
    const now = row.querySelector('.set-chip.now');
    const add = row.querySelector('.set-chip-add');
    const r = row.getBoundingClientRect();
    const c = now.getBoundingClientRect();
    const clipped = [...row.querySelectorAll('.set-chip')].some((chip) => chip.scrollWidth > chip.clientWidth + 1);
    return {
      chips: row.querySelectorAll('.set-chip').length, scrolls: row.scrollWidth > row.clientWidth + 1, clipped,
      nowSeen: c.left >= r.left - 1 && c.right <= r.right + 1, add: Boolean(add), page: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    };
  });
  check(fit.chips === 6 && fit.add && fit.nowSeen && !fit.clipped && fit.page, '360 여섯 칸 + "＋": ' + JSON.stringify(fit));
  await page.setViewportSize({ width: 390, height: 844 });
  await threeShots(page, shot, 'solo-3-six-plus');
}

export default async function ({ page, url, shot }) {
  await page.addInitScript(() => {
    try { localStorage.setItem('volume-coach.firstHints', JSON.stringify({ weight: true, done: true, rest: true })); } catch (err) { void err; }
  });
  await pt(page, url, shot);
  await solo(page, url, shot);
}

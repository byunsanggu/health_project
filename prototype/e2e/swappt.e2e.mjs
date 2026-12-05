// PT 중에 다른 운동으로 바꾸기 — 쉬는 동안 · 세트 준비(세기 전) · 몸 풀기에만. 세는 동안에는 ⋯에 없다.
//   · PT ⋯은 여섯 줄: 다른 운동으로 바꾸기 · 아픈 데가 있어요 · 주머니 모드 · PT 설정(빠르기 · 화면 켜 두기) · PT 끄기 · 운동 끝내기
//     (그 단계에만 있는 것 — 몸 풀기 건너뛰기 · 워밍업 빼기 · 건너뛰기 · 세트 완료 — 은 그 단계에만)
//   · 쉬는 동안 바꾸면 PT가 그 자리에서 잇는다 — "다음 운동 · 새 운동 · 1세트 / 남은 세트", 다음 종목 안내(있는 말 조각),
//     끝나면 새 운동 1세트부터. 되돌리기 · 다시 열어도 그대로.
import { begin, check, choosePt, focusPhase, focusText, onboard, ptGo, runUntil, skipPrep, skipWarm } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const menuNames = async (page) => (await page.locator('dialog[open] .menu-row .name').allTextContents()).map((text) => text.trim());
const nameOf = (page, id) => page.evaluate((exerciseId) => window.FitEngine.EXERCISES.find((item) => item.id === exerciseId).name, id);
const reps = async (page) => {
  const text = await page.locator('#focus-num').textContent().catch(() => '');
  return /^\d+$/.test(text) ? Number(text) : 0;
};
const setLine = async (page) => ((await focusText(page, '.focus-what')).match(/(\d+)세트 \/ (\d+)세트/) || [''])[0];

async function both(page, shot, name) {
  await shot(name + '-390');
  await page.setViewportSize({ width: 360, height: 640 });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), name + ': 360px에서 가로로 넘칩니다');
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
}

/** ⋯을 열어 줄 이름을 읽고 닫는다 */
async function menuRows(page) {
  await page.locator('#focus .focus-menu').click();
  const rows = await menuNames(page);
  await page.locator('dialog[open] .modal-close').click();
  return rows;
}

/** 다음 세트 준비(또는 워밍업) — 워밍업이면 건너뛰고 세트 준비까지 */
async function toCount(page) {
  if (await runUntil(page, ['warm', 'count']) === 'warm') {
    await skipWarm(page);
    await runUntil(page, 'count');
  }
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-12-01T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });
  await choosePt(page);
  await begin(page);

  // 몸 풀기 — 첫 운동을 바꿀 수 있다 · 여섯 줄
  await runUntil(page, 'prep');
  let rows = await menuRows(page);
  check(rows.includes('다른 운동으로 바꾸기') && rows.includes('몸 풀기 건너뛰기') && rows.length <= 6, '몸 풀기 ⋯: ' + rows.join(' / '));
  await skipPrep(page);

  // 세트 준비(세기 전) — 여섯 줄, 빠르기 · 화면 켜 두기는 PT 설정 안에, 휴식 줄이기 · 세트 고치기는 없다
  await toCount(page);
  const first = (await focusText(page, '.focus-name-text')).trim();
  await page.locator('#focus .focus-menu').click();
  rows = await menuNames(page);
  check(JSON.stringify(rows) === JSON.stringify(['다른 운동으로 바꾸기', '아픈 데가 있어요', '주머니 모드', 'PT 설정', 'PT 끄기', '운동 끝내기']),
    '세트 준비 ⋯: ' + rows.join(' / '));
  check(/빠르기 보통 · 화면 켜 두기 (켜짐|꺼짐)/.test(await page.locator('dialog .menu-row', { hasText: 'PT 설정' }).textContent()), 'PT 설정 둘째 줄이 다릅니다');
  await both(page, shot, '1-pt-menu');
  await page.locator('dialog .menu-row', { hasText: 'PT 설정' }).click();
  check(await page.locator('dialog .pt-rate button').count() === 5, 'PT 설정에 빠르기 다섯 칸이 없습니다');
  check(await page.locator('dialog .keep-awake-row').count() === 1, 'PT 설정에 화면 켜 두기가 없습니다');
  await both(page, shot, '2-pt-settings');
  await page.locator('dialog[open] .modal-close').click();

  // 세는 동안에는 ⋯에 바꾸기가 없다
  for (let i = 0; i < 240 && await reps(page) < 1; i += 1) await page.clock.runFor(500);
  check(await reps(page) >= 1, '세트를 세지 않습니다');
  rows = await menuRows(page);
  check(!rows.includes('다른 운동으로 바꾸기') && rows.length <= 6, '세는 중 ⋯: ' + rows.join(' / '));
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 });
  check(await setLine(page) === '2세트 / 3세트', '쉬는 동안 다음 세트: ' + await setLine(page));

  // 쉬는 동안 ⋯ › 다른 운동으로 바꾸기
  await page.locator('#focus .focus-menu').click();
  rows = await menuNames(page);
  check(rows.length <= 6 && rows[0] === '다른 운동으로 바꾸기' && !rows.includes('휴식 30초 줄이기'), '쉬는 중 ⋯: ' + rows.join(' / '));
  await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  const count = await page.locator('dialog .swap-row').count();
  check(count >= 1 && count <= 3, '바꿀 운동이 셋까지가 아닙니다: ' + count);
  await both(page, shot, '3-pt-swap-sheet');
  const to = await page.locator('dialog .swap-row').first().getAttribute('data-exercise');
  const toName = await nameOf(page, to);
  await page.evaluate(() => { window.__said.length = 0; });
  await page.locator('dialog .swap-row').first().click();
  check(await focusPhase(page) === 'rest', 'PT가 쉬는 시간을 이어 가지 않습니다: ' + await focusPhase(page));
  check((await focusText(page, '.focus-pos')).includes('다음 운동'), '다음 운동으로 안 보입니다');
  check((await focusText(page, '.focus-name-text')).trim() === toName, '쉬는 화면이 새 운동이 아닙니다: ' + await focusText(page, '.focus-name-text'));
  check(await setLine(page) === '1세트 / 2세트', '새 운동 세트 번호(남은 2세트): ' + await setLine(page));
  await page.clock.runFor(300);
  check((await page.evaluate(() => window.__said.join(' '))).includes(toName), '다음 종목 안내를 안 했습니다');
  await both(page, shot, '4-pt-after-swap');

  // 되돌리기 — 새 운동에 아무것도 안 했으면 원래대로
  await page.locator('#pt-toast .undo-btn').click();
  check((await focusText(page, '.focus-name-text')).trim() === first, '되돌리기 뒤 원래 운동이 아닙니다');
  check(await setLine(page) === '2세트 / 3세트', '되돌리기 뒤 세트: ' + await setLine(page));
  // 다시 바꾸고, 쉬는 시간이 끝나면 새 운동 1세트
  await page.locator('#focus .focus-menu').click();
  await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  await page.locator(`dialog .swap-row[data-exercise="${to}"]`).click();
  await ptGo(page, '다음 운동 시작');
  await toCount(page);
  check((await focusText(page, '.focus-name-text')).trim() === toName, 'PT가 새 운동으로 안 갔습니다: ' + await focusText(page, '.focus-name-text'));
  check(await setLine(page) === '1세트 / 2세트', 'PT 새 운동 세트 번호: ' + await setLine(page));

  // 세트 준비 중에도 바꾸기가 있다 — 다시 열어도(앱이 꺼졌다 켜져도) 바꾼 운동 그대로
  rows = await menuRows(page);
  check(rows.includes('다른 운동으로 바꾸기'), '세트 준비 ⋯에 바꾸기가 없습니다: ' + rows.join(' / '));
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('focus').hidden);
  await page.clock.runFor(100);
  check((await focusText(page, '.focus-name-text')).trim() === toName, '다시 열었더니 바꾼 운동이 아닙니다: ' + await focusText(page, '.focus-name-text'));
  const extras = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.todayExtras, KEY);
  check((extras.swaps || []).some((swap) => swap.to === to && swap.done === 1 && swap.sets === 2), '바꾼 것이 저장되지 않았습니다: ' + JSON.stringify(extras.swaps));
}

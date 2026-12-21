// 운동 안의 목록 창에서 바꾸기(PT) · 바꾼 운동을 또 바꾸기 — "요기서 운동 바꾸기가 없어", "운동 바꾸기 하면 또다시 운동 못 바꾸네"
//   · 워밍업 사이 · 워밍업 준비에도 ⋯에 "다른 운동으로 바꾸기"(전에는 바꾸면 새 운동이 워밍업부터라 다시 바꿀 수가 없었다)
//   · 세트 준비(세기 전) · 쉬는 동안 목록 창의 지금 · 남은 줄에 "바꾸기", 세는 동안에는 없다
//   · 쉬는 동안 뒤 운동을 바꾸면 PT는 쉬던 그대로(지금 운동 · 위 숫자 그대로), 되돌리기
//   · 쉬는 동안 지금 운동(1세트 함) A → B(목록) → C(⋯ — 맨 위 "원래 운동으로") → 다음 운동 시작 → 워밍업 · 세트 준비에서 ⋯ → "원래 운동으로" A
import { begin, check, choosePt, focusPhase, focusText, onboard, ptGo, restGuideOff, runUntil, setChips, skipPrep, skipWarm } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const name = async (page) => (await focusText(page, '.focus-name-text')).trim();
const counter = async (page) => (await focusText(page, '.progress-count')).replace(/\s/g, '');
const reps = async (page) => {
  const text = await page.locator('#focus-num').textContent().catch(() => '');
  return /^\d+$/.test(text) ? Number(text) : 0;
};
const swaps = (page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key)).settings.todayExtras || {}).swaps || [], KEY);

async function openList(page) {
  await page.locator('#focus .focus-progress').click();
  await page.locator('dialog[open] .focus-list').waitFor();
}
function listRows(page) {
  return page.evaluate(() => [...document.querySelectorAll('dialog[open] .focus-list-item')].map((item) => ({
    no: item.querySelector('.focus-list-no').textContent.trim(),
    name: item.querySelector('.name').textContent.trim(),
    state: item.querySelector('.focus-list-state').textContent.trim(),
    swap: Boolean(item.querySelector('.focus-list-swap')),
  })));
}
async function closeDialog(page) {
  await page.locator('dialog[open] .modal-close').first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}
async function menuHasSwap(page) {
  await page.locator('#focus .focus-menu').click();
  const has = await page.locator('dialog[open] .menu-row', { hasText: '다른 운동으로 바꾸기' }).count() === 1;
  await closeDialog(page);
  return has;
}

export default async function ({ page, url, shot }) {
  await page.addInitScript(() => {
    try { localStorage.setItem('volume-coach.firstHints', JSON.stringify({ weight: true, done: true, rest: true })); } catch (err) { void err; }
  });
  await page.clock.install({ time: new Date('2026-12-01T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep');
  await skipPrep(page);
  // 워밍업 준비 · 워밍업 사이에도 바꿀 수 있다(세는 중이 아니면)
  if (await runUntil(page, ['warm', 'count']) === 'warm') {
    check(await menuHasSwap(page), '워밍업 준비 ⋯에 "다른 운동으로 바꾸기"가 없습니다');
    // 워밍업 준비 중 목록에서 뒤 운동을 바꿔도 하던 워밍업 그대로
    const warmName = await name(page);
    await openList(page);
    check(await page.locator('dialog[open] .focus-list-swap').count() >= 2, '워밍업 준비 목록에 "바꾸기"가 없습니다');
    const last = page.locator('dialog[open] .focus-list-item').last();
    const lastName = (await last.locator('.name').textContent()).trim();
    await last.locator('.focus-list-swap').click();
    await page.locator('dialog[open] .swap-row').first().click();
    await page.clock.runFor(300);
    // 고르는 동안은 바꾸기 창이 멈춰 두고, 바꾸면 하던 워밍업을 그대로 잇는다
    check(await focusPhase(page) === 'warm', '뒤 운동을 바꿨더니 워밍업이 아닙니다: ' + await focusPhase(page));
    check(await name(page) === warmName, '뒤 운동을 바꿨더니 워밍업 하던 운동이 바뀌었습니다: ' + await name(page));
    await page.locator('#pt-toast .undo-btn').click();
    await openList(page);
    check((await listRows(page)).slice(-1)[0].name === lastName, '되돌린 뒤 마지막 운동: ' + JSON.stringify((await listRows(page)).slice(-1)));
    await closeDialog(page);
    await skipWarm(page);
    await runUntil(page, 'count');
  }
  const nameA = await name(page);
  const count0 = await counter(page);
  const total = Number(count0.split('/')[1]);
  check(count0 === '1/' + total, '위 숫자: ' + count0);

  // 1) 세트 준비(세기 전) — 목록 창의 지금 · 남은 줄에 "바꾸기"
  await openList(page);
  let rows = await listRows(page);
  check(rows.length === total && rows[0].state === '지금' && rows.every((row) => row.swap), '세트 준비 목록: ' + JSON.stringify(rows));
  await closeDialog(page);
  // 세는 동안에는 "바꾸기"가 없다
  for (let i = 0; i < 240 && await reps(page) < 1; i += 1) await page.clock.runFor(500);
  check(await reps(page) >= 1, '세지 않습니다');
  await openList(page);
  check(await page.locator('dialog[open] .focus-list-swap').count() === 0, '세는 중인데 목록에 "바꾸기"가 있습니다');
  await closeDialog(page);
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 });
  await page.clock.runFor(300);
  check(await name(page) === nameA && await counter(page) === count0, '쉬는 화면: ' + await name(page) + ' ' + await counter(page));

  // 2) 쉬는 동안 셋째 운동의 "바꾸기" — PT는 쉬던 그대로(지금 운동 · 위 숫자), 되돌리기
  await openList(page);
  rows = await listRows(page);
  check(rows.every((row) => row.swap), '쉬는 동안 목록: ' + JSON.stringify(rows));
  const third = rows[2].name;
  await page.locator('dialog[open] .focus-list-item').nth(2).locator('.focus-list-swap').click();
  check((await page.locator('dialog[open] .modal-head h3').textContent()).trim() === third, '바꾸기 창이 셋째 운동이 아닙니다');
  await page.locator('dialog[open] .swap-row').first().click();
  await page.clock.runFor(300);
  check(await focusPhase(page) === 'rest' && await name(page) === nameA && await counter(page) === count0,
    `뒤 운동을 바꿨더니 PT가 바뀌었습니다: ${await focusPhase(page)} ${await name(page)} ${await counter(page)}`);
  check(await page.locator('#pt-toast .undo-btn').count() === 1, '되돌리기가 없습니다');
  await page.locator('#pt-toast .undo-btn').click();
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total && rows[2].name === third, '되돌린 뒤 셋째 줄: ' + JSON.stringify(rows[2]));

  // 3) 지금 운동(1세트 함) A → B — 목록의 "바꾸기". 쉬고 나면 B, 끝낸 1세트는 A에(같은 번호 · 위 숫자 그대로)
  const strip0 = await setChips(page);
  await page.locator('dialog[open] .focus-list-item').nth(0).locator('.focus-list-swap').click();
  await page.locator('dialog[open] .swap-row').first().click();
  await page.clock.runFor(300);
  const nameB = await name(page);
  check(await focusPhase(page) === 'rest' && nameB !== nameA && await counter(page) === count0, `A → B: ${await focusPhase(page)} ${nameB} ${await counter(page)}`);
  const stripB = await setChips(page);
  check(stripB.total === strip0.total - 1 && /^now( next)*$/.test(stripB.states), 'B 세트 띠: ' + JSON.stringify(stripB));

  // B → C — ⋯에서. 맨 위 "원래 운동으로"(A), B 자리에 C(빈 B 줄 없이 · 개수 그대로)
  await page.locator('#focus .focus-menu').click();
  await page.locator('dialog[open] .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  check(await page.locator('dialog[open] .swap-back').count() === 1 && (await page.locator('dialog[open] .swap-back').textContent()).includes(nameA), '"원래 운동으로"가 없습니다');
  await page.locator('dialog[open] .swap-row:not(.swap-back)').first().click();
  await page.clock.runFor(300);
  const nameC = await name(page);
  check(await focusPhase(page) === 'rest' && nameC !== nameB && nameC !== nameA && await counter(page) === count0, `B → C: ${await focusPhase(page)} ${nameC} ${await counter(page)}`);
  check((await setChips(page)).states === stripB.states, 'C 세트 띠: ' + JSON.stringify(await setChips(page)));
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total + 1 && rows[0].name === nameA && rows[1].name === nameC && rows[1].no === '1' && !rows.some((row) => row.name === nameB),
    'B → C 뒤 목록: ' + JSON.stringify(rows.slice(0, 3)));
  await closeDialog(page);

  // 다음 운동 시작 → C의 워밍업이나 세트 준비 — 거기서도 ⋯에 바꾸기가 있다. 맨 위 "원래 운동으로" → A(끝낸 1세트 그대로)
  await ptGo(page, '다음 운동 시작');
  const phaseC = await runUntil(page, ['warm', 'count'], { maxMs: 20000 });
  check(await name(page) === nameC, 'C를 시작하지 않았습니다: ' + await name(page));
  check(await menuHasSwap(page), `C의 ${phaseC === 'warm' ? '워밍업' : '세트 준비'}에 "다른 운동으로 바꾸기"가 없습니다`);
  await page.locator('#focus .focus-menu').click();
  await page.locator('dialog[open] .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  await page.locator('dialog[open] .swap-back').click();
  await page.clock.runFor(300);
  const phaseA = await runUntil(page, ['warm', 'count'], { maxMs: 20000 });
  if (phaseA === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  check(await name(page) === nameA && await counter(page) === count0, `원래 운동으로: ${await name(page)} ${await counter(page)}`);
  const stripA = await setChips(page);
  check(stripA.total === strip0.total && stripA.states === strip0.states, '원래 운동 세트 띠: ' + JSON.stringify(stripA) + ' / 처음 ' + JSON.stringify(strip0));
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total && rows[0].name === nameA && rows[0].state === '지금' && !rows.some((row) => row.name === nameC), '원래 운동으로 뒤 목록: ' + JSON.stringify(rows.slice(0, 3)));
  check((await swaps(page)).length === 0, '원래 운동으로 돌아왔는데 바꾸기 기록이 남았습니다: ' + JSON.stringify(await swaps(page)));
  await closeDialog(page);
  await shot('back-to-a');
}

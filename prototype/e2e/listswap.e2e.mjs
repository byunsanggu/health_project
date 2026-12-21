// 운동 안의 목록 창에서 바꾸기(혼자) — "요기서 운동 바꾸기가 없어", "운동 바꾸기 하면 또다시 운동 못 바꾸네"
//   · 지금 · 남은 운동 줄에 조용한 "바꾸기"(손가락 40px 이상 · 이름을 가리지 않는다). 끝낸 운동 줄에는 없다
//   · 누르면 그 운동의 바꾸기 창(비슷한 운동 셋 · 이름으로 찾기) — 줄을 누른 것(그 운동으로 가기)이 아니다
//   · 뒤 운동을 바꾸면 지금 운동 · 위 "2 / 7"은 그대로, 목록에 새 운동, 되돌리기로 원래대로
//   · 바꾼 운동을 또 바꾼다 — A → B → C(빈 B 줄 없이 · 개수 그대로) → 맨 위 "원래 운동으로" A(끝낸 세트 그대로). 목록 · 위 숫자 · 세트 띠
import { check, onboard, startWorkout, doneSet, skipRest, setChips, stageMenu, threeShots } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const text = async (page, sel) => ((await page.locator(sel).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const stageName = (page) => text(page, '#solo-stage .stage-name');
const counter = async (page) => (await text(page, '#solo-stage .progress-count')).replace(/\s/g, '');
const swaps = (page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key)).settings.todayExtras || {}).swaps || [], KEY);

async function openList(page) {
  await page.locator('#solo-stage .stage-back').click();
  await page.locator('dialog[open] .focus-list').waitFor();
}

/** 목록 창의 줄 — 번호 · 이름 · 상태 · "바꾸기"가 있는지 */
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

/** "바꾸기"가 40px 이상이고 이름 · 상태와 겹치지 않는가 — 어긋난 것을 글로 */
function swapFit(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const item of document.querySelectorAll('dialog[open] .focus-list-item')) {
      const btn = item.querySelector('.focus-list-swap');
      if (!btn) continue;
      const b = btn.getBoundingClientRect();
      const name = item.querySelector('.name').getBoundingClientRect();
      const sets = item.querySelector('.plan-sets').getBoundingClientRect();
      const pill = item.querySelector('.focus-list-state').getBoundingClientRect();
      const row = item.querySelector('.focus-list-row').getBoundingClientRect();
      const label = item.querySelector('.name').textContent.trim();
      if (b.height < 40) bad.push(label + ' 높이 ' + Math.round(b.height));
      if (Math.max(name.right, sets.right) > b.left + 0.5) bad.push(label + ' 이름과 겹침');
      if (b.right > pill.left + 0.5) bad.push(label + ' 상태와 겹침');
      if (b.top < row.top - 0.5 || b.bottom > row.bottom + 0.5) bad.push(label + ' 줄 밖');
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) bad.push('가로 스크롤');
    return bad;
  });
}

export default async function ({ page, url, shot }) {
  // 첫날 안내 말풍선은 다른 시험(beginnerflow)이 본다 — 여기서는 목록 · 띠를 가리지 않게
  await page.addInitScript(() => {
    try { localStorage.setItem('volume-coach.firstHints', JSON.stringify({ weight: true, done: true, rest: true })); } catch (err) { void err; }
  });
  await page.clock.install({ time: new Date('2026-12-01T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });
  await startWorkout(page);

  // 첫 운동을 다 하고 둘째 운동 1세트 — 목록에 완료 · 지금(반쯤) · 남음
  const first = await stageName(page);
  for (let i = 0; i < 10 && await stageName(page) === first; i += 1) {
    await skipRest(page);
    await page.locator('#solo-stage .now-done, #solo-stage .now-next').first().click();
  }
  await skipRest(page);
  const nameA = await stageName(page);
  check(nameA !== first, '둘째 운동으로 넘어가지 않았습니다');
  await doneSet(page);
  const count0 = await counter(page);
  check(/^2\/\d+$/.test(count0), '위 숫자가 2번째가 아닙니다: ' + count0);
  const total = Number(count0.split('/')[1]);

  // 1) 목록 창 — 완료 줄에는 "바꾸기"가 없고, 지금 · 남은 줄에는 있다
  await openList(page);
  let rows = await listRows(page);
  check(rows.length === total, '목록 줄 수: ' + rows.length + ' / ' + total);
  check(rows[0].state === '완료' && !rows[0].swap, '끝낸 운동 줄: ' + JSON.stringify(rows[0]));
  check(rows[1].state === '지금' && rows[1].swap && rows[1].name === nameA, '지금 줄: ' + JSON.stringify(rows[1]));
  check(rows.slice(2).every((row) => row.state === '남음' && row.swap), '남은 줄: ' + JSON.stringify(rows.slice(2)));
  check(await page.locator('dialog[open] .focus-list-row .focus-list-swap').count() === 0, '"바꾸기"가 줄 단추 안에 들어 있습니다');
  check((await swapFit(page)).length === 0, '390 "바꾸기": ' + (await swapFit(page)).join(' / '));
  await page.setViewportSize({ width: 360, height: 640 });
  check((await swapFit(page)).length === 0, '360 "바꾸기": ' + (await swapFit(page)).join(' / '));
  await page.setViewportSize({ width: 390, height: 844 });
  await threeShots(page, shot, '1-list');

  // 2) 남은 넷째 운동의 "바꾸기" — 그 운동의 바꾸기 창(줄을 누른 것이 아니다: 운동 화면은 그대로)
  const fourth = rows[3].name;
  await page.locator('dialog[open] .focus-list-item').nth(3).locator('.focus-list-swap').click();
  check(await text(page, 'dialog[open] .modal-head h3') === fourth, '바꾸기 창 제목이 넷째 운동이 아닙니다: ' + await text(page, 'dialog[open] .modal-head h3'));
  check(await text(page, 'dialog[open] .modal-head .pattern') === '다른 운동으로 바꾸기', '바꾸기 창이 아닙니다');
  const offered = await page.locator('dialog[open] .swap-row').count();
  check(offered >= 1 && offered <= 3 && await page.locator('dialog[open] .swap-search').count() === 1, '바꾸기 창: 줄 ' + offered + '개 · 찾기 칸');
  check(await page.locator('dialog[open] .swap-back').count() === 0, '바꾼 적 없는 운동에 "원래 운동으로"가 있습니다');
  check(await stageName(page) === nameA, '"바꾸기"를 눌렀는데 운동 화면이 바뀌었습니다');
  await threeShots(page, shot, '2-swap-sheet');
  const toFourth = (await page.locator('dialog[open] .swap-row').first().getAttribute('data-exercise'));
  const toFourthName = await page.evaluate((id) => window.FitEngine.EXERCISES.find((item) => item.id === id).name, toFourth);
  await page.locator('dialog[open] .swap-row').first().click();
  check(await page.locator('dialog[open]').count() === 0, '바꾼 뒤에도 창이 떠 있습니다');
  check(await stageName(page) === nameA && await counter(page) === count0, `뒤 운동을 바꿨더니 지금 운동 · 숫자가 바뀌었습니다: ${await stageName(page)} ${await counter(page)}`);
  check(/바꿨습니다/.test(await text(page, '#pt-toast span')) && await page.locator('#pt-toast .undo-btn').count() === 1, '바꾸기 알림 · 되돌리기: ' + await text(page, '#pt-toast'));
  // 되돌리기 — 원래 운동으로
  await page.locator('#pt-toast .undo-btn').click();
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total && rows[3].name === fourth, '되돌린 뒤 넷째 줄: ' + JSON.stringify(rows[3]));
  // 다시 바꾸면 목록에 새 운동 — 개수 그대로
  await page.locator('dialog[open] .focus-list-item').nth(3).locator('.focus-list-swap').click();
  await page.locator(`dialog[open] .swap-row[data-exercise="${toFourth}"]`).click();
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total && rows[3].name === toFourthName && rows[3].no === '4', '바꾼 뒤 넷째 줄: ' + JSON.stringify(rows[3]));
  check(await stageName(page) === nameA && await counter(page) === count0, '바꾼 뒤 지금 운동 · 숫자: ' + await counter(page));

  // 3) 바꾼 운동을 또 바꾼다 — 지금 운동(1세트 함) A → B: A의 끝낸 1세트는 A에, 남은 세트는 B(같은 번호 · 위 숫자 그대로)
  const strip0 = await setChips(page, '#solo-stage');
  await page.locator('dialog[open] .focus-list-item').nth(1).locator('.focus-list-swap').click();
  check(await page.locator('dialog[open] .swap-back').count() === 0, 'A에 "원래 운동으로"가 있습니다');
  await page.locator('dialog[open] .swap-row').first().click();
  const nameB = await stageName(page);
  check(nameB !== nameA && await counter(page) === count0, `A → B 뒤: ${nameB} ${await counter(page)}`);
  const stripB = await setChips(page, '#solo-stage');
  check(stripB.total === strip0.total - 1 && /^now( next)*$/.test(stripB.states), 'B 세트 띠: ' + JSON.stringify(stripB));
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total + 1 && rows[1].name === nameA && rows[1].state === '완료' && rows[2].name === nameB && rows[2].state === '지금' && rows[2].no === '2',
    'A → B 뒤 목록: ' + JSON.stringify(rows.slice(0, 4)));
  await closeDialog(page);

  // B → C — ⋯에서(같은 창). B에 아무것도 안 했으니 맨 위에 "원래 운동으로"(A), B 자리에 그대로 C(빈 B 줄 없이)
  await stageMenu(page, '다른 운동으로 바꾸기');
  const back = page.locator('dialog[open] .swap-back');
  check(await back.count() === 1 && (await back.textContent()).includes(nameA), '"원래 운동으로" 줄: ' + await text(page, 'dialog[open] .swap-back'));
  check(await page.locator('dialog[open] .swap-row').first().getAttribute('class').then((cls) => cls.includes('swap-back')), '"원래 운동으로"가 맨 위가 아닙니다');
  check(await page.locator('dialog[open] .swap-row:not(.swap-back)').count() >= 1, 'B에서 바꿀 운동이 없습니다');
  await threeShots(page, shot, '3-swap-back-row');
  await page.locator('dialog[open] .swap-row:not(.swap-back)').first().click();
  const nameC = await stageName(page);
  check(nameC !== nameB && nameC !== nameA && await counter(page) === count0, `B → C 뒤: ${nameC} ${await counter(page)}`);
  const stripC = await setChips(page, '#solo-stage');
  check(stripC.total === stripB.total && stripC.states === stripB.states, 'C 세트 띠: ' + JSON.stringify(stripC));
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total + 1 && rows[2].name === nameC && rows[2].no === '2' && !rows.some((row) => row.name === nameB),
    'B → C 뒤 목록: ' + JSON.stringify(rows.slice(0, 4)));
  // 기록은 하나로 — A → C(끝낸 1세트), 다시 열어도 같은 줄이 나온다
  const kept = (await swaps(page)).filter((one) => one.done === 1);
  check(kept.length === 1 && kept[0].to !== undefined && (await page.evaluate((id) => window.FitEngine.EXERCISES.find((item) => item.id === id).name, kept[0].to)) === nameC,
    '바꾸기 기록: ' + JSON.stringify(await swaps(page)));

  // C → A — 목록의 "바꾸기"에서 맨 위 "원래 운동으로". A의 끝낸 1세트 그대로, 남은 세트도 A로
  await page.locator('dialog[open] .focus-list-item').nth(2).locator('.focus-list-swap').click();
  await page.locator('dialog[open] .swap-back').click();
  check(await stageName(page) === nameA && await counter(page) === count0, `원래 운동으로 뒤: ${await stageName(page)} ${await counter(page)}`);
  check(/원래 운동/.test(await text(page, '#pt-toast span')), '원래 운동 알림: ' + await text(page, '#pt-toast'));
  const stripBack = await setChips(page, '#solo-stage');
  check(stripBack.total === strip0.total && stripBack.states === strip0.states, '원래 운동 세트 띠: ' + JSON.stringify(stripBack) + ' / 처음 ' + JSON.stringify(strip0));
  await openList(page);
  rows = await listRows(page);
  check(rows.length === total && rows[1].name === nameA && rows[1].state === '지금' && !rows.some((row) => row.name === nameC), '원래 운동으로 뒤 목록: ' + JSON.stringify(rows.slice(0, 4)));
  check(!(await swaps(page)).some((one) => one.done === 1), '원래 운동으로 돌아왔는데 기록이 남았습니다: ' + JSON.stringify(await swaps(page)));
  await closeDialog(page);
}

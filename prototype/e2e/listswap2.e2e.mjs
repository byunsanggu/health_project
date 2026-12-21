// 운동 안의 목록 창에서 바꾸기 — 슈퍼세트 짝의 뒤 운동 · 하루 두 번째 운동(혼자)도 지금 바꾸기 규칙 그대로
//   · 슈퍼세트로 묶은 둘 중 뒤 운동을 목록에서 바꾸면 지금 운동 · 위 숫자는 그대로, 바꾼 운동이 그 자리에. 짝은 풀린다
//     (⋯의 바꾸기와 같다 — 남은 앞 운동은 혼자 하는 운동처럼 쉰다)
//   · 하루 두 번째 운동에서도 목록의 "바꾸기"로 바꾸고, 또 바꾸고(B → C), "원래 운동으로" 돌아온다
import { check, doneSet, freshStorage, onboard, skipRest, stageMenu, startWorkout, todayDetail } from './lib.mjs';

const text = async (page, sel) => ((await page.locator(sel).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const stageName = (page) => text(page, '#solo-stage .stage-name');
const counter = async (page) => (await text(page, '#solo-stage .progress-count')).replace(/\s/g, '');

async function openList(page) {
  await page.locator('#solo-stage .stage-back').click();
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
async function closeDialogs(page) {
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(60);
  }
}

async function superset(page, url) {
  await page.clock.install({ time: new Date('2026-12-01T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });
  // 오늘 목록 › 편집 › 묶기 — 셋째 운동과 그다음 묶을 수 있는 운동을 슈퍼세트로
  await todayDetail(page);
  await page.locator('.list-edit').click();
  await page.locator('.head-actions .demo-open', { hasText: '묶기' }).click();
  await page.locator('dialog[open] .pair-row').nth(2).click();
  const firstPick = await text(page, 'dialog[open] .pair-row.picking .name');
  const free = page.locator('dialog[open] .pair-row:not(.picking):not([disabled])');
  let partner = '';
  for (let i = 0; i < await free.count() && !partner; i += 1) {
    const row = free.nth(i);
    const label = await text(page, `dialog[open] .pair-row:not(.picking):not([disabled]) >> nth=${i} >> .name`);
    const all = await page.locator('dialog[open] .pair-row .name').allTextContents();
    if (all.map((one) => one.trim()).indexOf(label) > 2) { await row.click(); partner = label; }
  }
  check(partner, '셋째 운동과 묶을 운동이 없습니다');
  await page.locator('dialog[open] .finish', { hasText: '슈퍼세트로 묶기' }).click();
  await page.locator('dialog[open] .finish', { hasText: '이대로 하기' }).click();
  await closeDialogs(page);
  await startWorkout(page);
  const now = await stageName(page);
  const count0 = await counter(page);

  // 짝의 뒤 운동(partner) — 목록에서 바로 앞 운동(firstPick) 뒤에 있다
  await openList(page);
  let rows = await listRows(page);
  const at = rows.findIndex((row) => row.name === partner);
  check(at > 0 && rows[at - 1].name === firstPick && rows[at].swap, '묶은 짝이 나란히 없습니다: ' + JSON.stringify(rows));
  await page.locator('dialog[open] .focus-list-item').nth(at).locator('.focus-list-swap').click();
  check((await text(page, 'dialog[open] .modal-head h3')) === partner, '바꾸기 창이 짝의 뒤 운동이 아닙니다');
  await page.locator('dialog[open] .swap-row').first().click();
  check(await stageName(page) === now && await counter(page) === count0, `짝을 바꿨더니 지금 운동 · 숫자가 바뀌었습니다: ${await stageName(page)} ${await counter(page)}`);
  await openList(page);
  rows = await listRows(page);
  const swapped = rows[at].name;
  check(swapped !== partner && rows[at - 1].name === firstPick && rows.length === Number(count0.split('/')[1]), '짝을 바꾼 뒤 목록: ' + JSON.stringify(rows));
  // 짝의 앞 운동으로 가서 한 세트 — 바꾼 운동과 번갈아 하지 않는다(짝이 풀렸다), 없는 운동으로 옮기라는 말도 없다
  await page.locator('dialog[open] .focus-list-item').nth(at - 1).locator('.focus-list-row').click();
  check(await stageName(page) === firstPick, '목록에서 짝의 앞 운동으로 가지 않았습니다');
  await doneSet(page);
  const restLine = await text(page, '#solo-stage .stage-line');
  check(!restLine.includes(partner), '바꾼 짝으로 옮기라고 합니다: ' + restLine);
}

/** 근력 운동 두 세트 하고 오늘 마치기(twoaday와 같다) */
async function strengthDay(page) {
  await startWorkout(page);
  await doneSet(page);
  await skipRest(page);
  await doneSet(page);
  await skipRest(page);
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();
  await closeDialogs(page);
  await page.locator('.done-card').waitFor();
}

async function secondPart(page, url) {
  await freshStorage(page, url);
  await page.clock.setSystemTime(new Date('2026-10-19T08:00:00+09:00')); // 월요일 아침
  await page.goto(url);
  await onboard(page, { days: 4 });
  await strengthDay(page);
  await page.clock.setSystemTime(new Date('2026-10-19T18:00:00+09:00'));
  await page.locator('.done-card .second-open').click();
  await page.locator('dialog[open] .second-next').click();
  await page.locator('.second-kicker').waitFor();
  await startWorkout(page);
  await doneSet(page);
  await skipRest(page);
  const now = await stageName(page);
  const count0 = await counter(page);
  const total = Number(count0.split('/')[1]);

  // 두 번째 운동 — 남은 셋째 운동을 목록에서 바꾼다(지금 운동 · 숫자 그대로)
  await openList(page);
  let rows = await listRows(page);
  check(rows.length === total && rows[2].swap, '두 번째 운동 목록: ' + JSON.stringify(rows));
  const nameA = rows[2].name;
  await page.locator('dialog[open] .focus-list-item').nth(2).locator('.focus-list-swap').click();
  await page.locator('dialog[open] .swap-row').first().click();
  check(await stageName(page) === now && await counter(page) === count0, '두 번째 운동에서 바꿨더니 지금 운동 · 숫자가 바뀌었습니다');
  await openList(page);
  rows = await listRows(page);
  const nameB = rows[2].name;
  check(nameB !== nameA && rows.length === total, 'A → B 뒤: ' + JSON.stringify(rows));
  // B → C(또 바꾸기) — 맨 위에 "원래 운동으로"
  await page.locator('dialog[open] .focus-list-item').nth(2).locator('.focus-list-swap').click();
  check((await text(page, 'dialog[open] .swap-back')).includes(nameA), '"원래 운동으로"가 없습니다');
  await page.locator('dialog[open] .swap-row:not(.swap-back)').first().click();
  await openList(page);
  rows = await listRows(page);
  const nameC = rows[2].name;
  check(nameC !== nameB && nameC !== nameA && rows.length === total && await counter(page) === count0, 'B → C 뒤: ' + JSON.stringify(rows));
  // C → A
  await page.locator('dialog[open] .focus-list-item').nth(2).locator('.focus-list-swap').click();
  await page.locator('dialog[open] .swap-back').click();
  await openList(page);
  rows = await listRows(page);
  check(rows[2].name === nameA && rows.length === total && await counter(page) === count0 && await stageName(page) === now, '원래 운동으로 뒤: ' + JSON.stringify(rows));
  await closeDialogs(page);
}

export default async function ({ page, url }) {
  await superset(page, url);
  await secondPart(page, url);
}

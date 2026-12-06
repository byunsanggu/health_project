// 운동 중에 다른 운동으로 바꾸기 — "누가 풀업 사용하고 있거나 하기 싫으면 다른 운동으로 대체가 필요할 듯."
//   · 혼자 운동 ⋯은 여섯 줄: 다른 운동으로 바꾸기 · 아픈 데가 있어요 · 이 운동 빼기 · 이 운동 설정 · PT 코치 켜기 · 운동 끝내기
//     (기구에 사람이 있어요 · 이 기구가 없어요 · 맨 뒤로 미루기 · 횟수 범위 · 쉬는 시간 · 단위는 두 창 안으로)
//   · 바꾸기 창: 비슷한 운동 셋까지(첫 줄이 추천, 그림 · 오늘 처방 · 처음이면 "처음 — 가볍게 시작") → "앞으로도 이걸로" →
//     "나중에 하기 · 이 기구가 없어요"
//   · 한 세트 한 뒤 바꾸면 남은 세트만 새 운동으로, 끝낸 세트는 원래 운동 기록에 — 되돌리기 · 다시 열어도 그대로 · 끝내면 기록에 둘 다
//   · 철봉에 사람이 있으면(풀업) 랫 풀다운이 맨 앞
//   · 앞으로도 이걸로 — 다음 주(번갈아 하는 주)는 원래 짝, 다다음 주(같은 쪽 주)에 바꾼 운동
import { check, doneSet, onboard, skipRest, stageMenu, startWorkout, tab, todayDetail } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const WEEK1 = '2026-12-01T18:00:00+09:00';
const WEEK2 = '2026-12-08T18:00:00+09:00';
const WEEK3 = '2026-12-15T18:00:00+09:00';

const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), KEY);
const swaps = async (page) => ((await saved(page)).settings.todayExtras || {}).swaps || [];
const menuNames = async (page) => (await page.locator('dialog[open] .menu-row .name').allTextContents()).map((text) => text.trim());
const stageName = (page) => page.locator('#solo-stage .stage-name').textContent();
const stageSet = (page) => page.locator('#solo-stage .stage-set-label').textContent();
const nameOf = (page, id) => page.evaluate((exerciseId) => window.FitEngine.EXERCISES.find((item) => item.id === exerciseId).name, id);

async function both(page, shot, name) {
  await shot(name + '-390');
  await page.setViewportSize({ width: 360, height: 640 });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), name + ': 360px에서 가로로 넘칩니다');
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
}

/** 오늘 목록(자세히)의 그 운동 줄 ⋯ */
async function rowMenu(page, name) {
  await todayDetail(page);
  const row = page.locator('.plan-row', { has: page.locator('.name', { hasText: new RegExp('^' + name) }) }).first();
  await row.locator('.row-menu').click();
}

async function addLift(page, query) {
  await todayDetail(page);
  await page.locator('.list-edit').click();
  await page.locator('.head-actions .demo-open', { hasText: '종목 추가' }).click();
  await page.locator('dialog input[type=search]').fill(query);
  await page.locator('dialog .add-lift-row', { hasText: new RegExp('^' + query) }).first().click();
  if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
}

async function addSession(page, date, exerciseIds) {
  await page.evaluate(({ key, day, ids }) => {
    const data = JSON.parse(localStorage.getItem(key));
    data.sessions = (data.sessions || []).concat([{
      id: 's-' + day, date: day, updatedAt: day + 'T10:00:00Z',
      sets: ids.flatMap((id) => [1, 2, 3].map(() => ({ exerciseId: id, weightKg: 8, reps: 12, rir: 2 }))),
    }]);
    localStorage.setItem(key, JSON.stringify(data));
  }, { key: KEY, day: date, ids: exerciseIds });
}

async function todayNames(page) {
  // 간단히(.simple-row) · 자세히(.plan-row) 어느 쪽이든 — 자세히를 한 번 펼치면 기억한다
  return page.evaluate(() => [...document.querySelectorAll('.simple-row .name, .plan-row .plan-name-btn')].map((node) => node.textContent.trim()));
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(WEEK1) });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });

  // 1) 앞으로도 이걸로 — 시작 전 목록 ⋯에서. 번갈아 하는 작은 운동 자리를 짝이 아닌 다른 운동으로
  const program = (await saved(page)).program;
  const day = program.templates[0];
  // 짝이 아닌 다른 운동을 고를 수 있는 자리를 찾는다(레터럴 레이즈는 이 헬스장에서 케이블 레터럴 레이즈뿐일 수 있다)
  let slotAt = -1;
  let slot = null;
  let mainName = '';
  let altName = '';
  let pick = null;
  for (let at = 0; at < day.slots.length && !pick; at += 1) {
    const one = day.slots[at];
    if (!one.alternate || (one.role !== 'isolation' && one.role !== 'accessory')) continue;
    slotAt = at;
    slot = one;
    mainName = await nameOf(page, one.exerciseId);
    altName = await nameOf(page, one.alternate.exerciseId);
    await rowMenu(page, mainName);
    const listRows = await menuNames(page);
    check(listRows.includes('다른 운동으로 바꾸기') && listRows.includes('이 운동 설정'), '목록 ⋯: ' + listRows.join(' / '));
    for (const gone of ['기구에 사람이 있어요', '맨 뒤로 미루기', '이 기구가 없어요', '횟수 범위 바꾸기', '쉬는 시간 바꾸기', '단위 바꾸기 (kg / lb)']) {
      check(!listRows.includes(gone), `목록 ⋯에 "${gone}"가 남아 있습니다`);
    }
    await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
    const options = await page.locator('dialog .swap-row').evaluateAll((rows) => rows.map((row) => row.dataset.exercise));
    pick = options.find((id) => id !== one.alternate.exerciseId) || null;
    if (!pick) await page.locator('dialog[open] .modal-close').click();
  }
  check(pick, '짝 말고 고를 운동이 있는 번갈아 하는 자리가 없습니다');
  const pickName = await nameOf(page, pick);
  await page.locator('dialog .swap-forever').click();
  check(await page.locator('dialog .swap-forever').getAttribute('aria-pressed') === 'true', '앞으로도 이걸로가 안 켜집니다');
  await page.locator(`dialog .swap-row[data-exercise="${pick}"]`).click();
  const changed = (await saved(page)).program.templates[0].slots[slotAt];
  check(changed.exerciseId === pick && changed.alternate && changed.alternate.exerciseId === slot.alternate.exerciseId,
    '앞으로도 이걸로가 프로그램 자리를 안 바꿨습니다: ' + JSON.stringify(changed));
  check((await page.locator('#pt-toast').textContent()).includes('앞으로도'), '알림에 앞으로도가 없습니다');

  // 2) 철봉에 사람이 있으면 — 풀업 대신 랫 풀다운이 맨 앞. 오늘 목록의 랫 풀다운은 먼저 오늘만 다른 운동으로 바꿔 둔다
  //    (오늘 목록에 있는 운동 · 오늘 뺀 운동은 후보가 아니다)
  await rowMenu(page, '랫 풀다운');
  await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  await page.locator('dialog .swap-row').first().click();
  check(!(await todayNames(page)).includes('랫 풀다운'), '시작 전 목록에서 바꿨는데 랫 풀다운이 남았습니다');
  await addLift(page, '풀업');
  await rowMenu(page, '풀업');
  await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  const pulls = await page.locator('dialog .swap-row').evaluateAll((rows) => rows.map((row) => row.dataset.exercise));
  check(pulls[0] === 'lat-pulldown', '풀업 대신 맨 앞이 랫 풀다운이 아닙니다: ' + pulls.join(', '));
  check(!pulls.includes('chin-up'), '같은 철봉의 친업이 셋 안에 있습니다: ' + pulls.join(', '));
  await page.locator('dialog[open] .modal-close').click();

  // 3) 혼자 — 한 세트 하고 ⋯
  await startWorkout(page);
  const first = (await stageName(page)).trim();
  check(/1세트 \/ 3세트/.test(await stageSet(page)), '첫 운동이 3세트가 아닙니다: ' + await stageSet(page));
  await doneSet(page);
  await page.locator('#solo-stage .stage-more').click();
  const rows = await menuNames(page);
  check(rows.length <= 6, '⋯이 여섯 줄이 넘습니다: ' + rows.join(' / '));
  check(JSON.stringify(rows) === JSON.stringify(['다른 운동으로 바꾸기', '아픈 데가 있어요', '이 운동 빼기', '이 운동 설정', 'PT 코치 켜기', '운동 끝내기']),
    '⋯ 줄: ' + rows.join(' / '));
  check((await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).textContent()).includes('기구가 없거나 사람이 쓰고 있을 때, 하기 싫을 때'), '바꾸기 둘째 줄이 다릅니다');
  await both(page, shot, '1-stage-menu');

  // 이 운동 설정 — 횟수 범위 · 쉬는 시간 · kg / lb 한 창
  await page.locator('dialog .menu-row', { hasText: '이 운동 설정' }).click();
  const settings = await menuNames(page);
  check(JSON.stringify(settings) === JSON.stringify(['횟수 범위', '쉬는 시간', '단위 (kg / lb)']), '이 운동 설정: ' + settings.join(' / '));
  await both(page, shot, '2-lift-settings');
  await page.locator('dialog[open] .modal-close').click();

  // 바꾸기 창 — 셋까지, 첫 줄 추천, 그림 · 오늘 처방, 앞으로도 이걸로, 나중에 하기 · 이 기구가 없어요
  await stageMenu(page, '다른 운동으로 바꾸기');
  const sheet = page.locator('dialog[open]');
  const count = await sheet.locator('.swap-row').count();
  check(count >= 1 && count <= 3, '바꿀 운동이 셋까지가 아닙니다: ' + count);
  check(await sheet.locator('.swap-row').first().locator('.swap-pick').textContent() === '추천', '첫 줄에 추천이 없습니다');
  check(await sheet.locator('.swap-pick').count() === 1, '추천이 하나가 아닙니다');
  check(await sheet.locator('.swap-row .lift-thumb').count() === count, '줄마다 그림이 없습니다');
  for (const line of await sheet.locator('.swap-row .plan-sets').allTextContents()) {
    check(/^2세트 × \d+~\d+회 · (\d+(\.\d+)?kg|맨몸|밴드)$/.test(line.trim()), '오늘 처방(남은 2세트): ' + line);
  }
  check(await sheet.locator('.swap-forever').count() === 1, '앞으로도 이걸로가 없습니다');
  check(await sheet.locator('.swap-more .swap-later').count() === 1, '나중에 하기가 없습니다');
  check(await sheet.locator('.swap-more .swap-nogear').count() === 1, '이 기구가 없어요가 없습니다');
  await both(page, shot, '3-swap-sheet');
  const to = await sheet.locator('.swap-row').first().getAttribute('data-exercise');
  const toName = await nameOf(page, to);
  await sheet.locator('.swap-row').first().click();
  check((await stageName(page)).trim() === toName, '바꾼 운동으로 안 넘어갔습니다: ' + await stageName(page));
  check(/1세트 \/ 2세트/.test(await stageSet(page)), '남은 세트가 2세트가 아닙니다: ' + await stageSet(page));
  check((await page.locator('#pt-toast').textContent()).includes(toName), '바꿨다는 알림이 없습니다');
  await both(page, shot, '4-after-swap');
  const records = await swaps(page);
  const last = records[records.length - 1];
  check(last && last.to === to && last.done === 1 && last.sets === 2, '바꾼 것을 적지 않았습니다: ' + JSON.stringify(records));

  // 되돌리기 — 새 운동에 아무것도 안 했으면 원래대로(2세트 / 3세트)
  await page.locator('#pt-toast .undo-btn').click();
  check((await stageName(page)).trim() === first, '되돌리기 뒤 원래 운동이 아닙니다: ' + await stageName(page));
  check(/2세트 \/ 3세트/.test(await stageSet(page)), '되돌리기 뒤 세트: ' + await stageSet(page));
  check((await swaps(page)).length === records.length - 1, '되돌렸는데 바꾼 것이 남았습니다: ' + JSON.stringify(await swaps(page)));

  // 다시 바꾸고 새 운동 한 세트
  await stageMenu(page, '다른 운동으로 바꾸기');
  await page.locator(`dialog .swap-row[data-exercise="${to}"]`).click();
  await skipRest(page);
  await doneSet(page);

  // 다시 열어도(앱이 꺼졌다 켜져도) 바꾼 그대로 — 새 운동 2세트째, 원래 운동 1세트는 기록에
  await page.reload();
  await page.waitForSelector('#solo-stage');
  check((await stageName(page)).trim() === toName, '다시 열었더니 바꾼 운동이 아닙니다: ' + await stageName(page));
  check(/2세트 \/ 2세트/.test(await stageSet(page)), '다시 열었더니 세트: ' + await stageSet(page));
  // 되돌리기 알림은 이제 없다 — 새 운동을 했다
  check(await page.locator('#pt-toast .undo-btn').count() === 0, '새 운동을 했는데 되돌리기가 남아 있습니다');
  await page.locator('#solo-stage .stage-back').click();
  await todayDetail(page);
  const plan = await page.evaluate(() => [...document.querySelectorAll('.plan-row')].map((row) => row.innerText.replace(/\s+/g, ' ')));
  check(plan.some((row) => row.startsWith(first) && /1세트/.test(row)), '원래 운동 줄(끝낸 1세트)이 없습니다: ' + plan.join(' | '));
  check(plan.some((row) => row.startsWith(toName) && /2세트/.test(row)), '바꾼 운동 줄(2세트)이 없습니다: ' + plan.join(' | '));

  // 끝내면 기록에 둘 다 — 원래 운동 1세트, 바꾼 운동 2세트
  await page.locator('.start-cta').click();
  if (await page.locator('dialog[open] .start-go').count()) await page.locator('dialog[open] .start-go').click();
  await page.waitForSelector('#solo-stage');
  await skipRest(page);
  await doneSet(page);
  await stageMenu(page, '운동 끝내기');
  const session = (await saved(page)).sessions.find((item) => item.date === '2026-12-01');
  const ids = session.sets.map((set) => set.exerciseId);
  check(ids.filter((id) => id === day.slots[0].exerciseId).length === 1, '원래 운동 1세트가 기록에 없습니다: ' + ids.join(', '));
  check(ids.filter((id) => id === to).length === 2, '바꾼 운동 2세트가 기록에 없습니다: ' + ids.join(', '));
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  await tab(page, '기록');
  const recordText = await page.locator('#screen').innerText();
  check(recordText.includes(first) && recordText.includes(toName), '기록 탭에 둘 다 안 보입니다');

  // 4) 앞으로도 이걸로 — 다음 주(짝수 주)는 원래 짝, 다다음 주(홀수 주)에 바꾼 운동
  await page.clock.setSystemTime(new Date(WEEK2));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  let names = await todayNames(page);
  check(names.includes(altName) && !names.includes(pickName), `2주차에 짝(${altName})이 아닙니다: ${names.join(', ')}`);
  await addSession(page, '2026-12-08', day.slots.map((one) => (one.alternate ? one.alternate.exerciseId : one.exerciseId)));
  await page.clock.setSystemTime(new Date(WEEK3));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  names = await todayNames(page);
  check(names.includes(pickName) && !names.includes(mainName), `3주차에 바꾼 운동(${pickName})이 아닙니다: ${names.join(', ')}`);
}

// 운동 직접 추가하기 — "운동 명도 직접 입력하는 건 어때?"
//   종목 추가에서 없는 이름(펙덱 리어델트)을 찾으면 맨 아래 "‘펙덱 리어델트’ 직접 추가하기 ›" 한 줄 → 1/2 이름(있는 운동과 같은
//   이름이면 막는다) → 2/2 가장 비슷한 운동(리버스 펙덱) → "기록 · 무게 계산은 ‘리버스 펙덱’처럼 합니다" · 처음 무게 한 번 →
//   오늘 목록에 → 두 세트(그림은 비슷한 운동 것에 "비슷한 동작") → 끝내기 → 기록에 그 이름 → 다음 날 다시 넣으면 "지난번" →
//   내 정보 › 내가 만든 운동에서 이름 바꾸기(지난 기록도 새 이름) → 지우기(기록은 남기고 목록에서만) → 종목 추가에 안 나온다.
import {
  check, doneSet, liftFirst, onboard, openAddLift, skipRest, stageMenu, startWorkout, tab, threeShots,
} from './lib.mjs';

const NAME = '펙덱 리어델트';
const RENAMED = '리어델트 펙덱 머신';
const saved = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').settings || {}));

async function finishToday(page) {
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-18T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);

  // 찾기가 먼저 — 없는 이름이면 "직접 추가하기" 한 줄만
  await openAddLift(page);
  await page.locator('dialog input[type=search]').fill(NAME);
  const create = page.locator('dialog .custom-create');
  check(await create.count() === 1, '"직접 추가하기" 줄이 없습니다');
  check((await create.locator('.name').textContent()).trim() === `‘${NAME}’ 직접 추가하기`, '줄 글: ' + await create.textContent());
  check(await page.locator('dialog .add-lift-row').count() === 0, '없는 이름인데 다른 운동이 보입니다');
  await threeShots(page, shot, '1-search-create');
  // 찾은 것이 있어도 맨 아래에 늘 있다
  await page.locator('dialog input[type=search]').fill('펙덱');
  check(await page.locator('dialog .add-lift-row').count() >= 2, '"펙덱"으로 찾은 운동이 없습니다');
  check(await page.locator('dialog .custom-create').count() === 1, '찾은 것이 있으면 "직접 추가하기"가 사라집니다');
  await page.locator('dialog input[type=search]').fill(NAME);
  await page.locator('dialog .custom-create').click();

  // 1/2 이름 — 검색어 그대로. 카탈로그 이름과 같으면 막는다(띄어쓰기만 달라도)
  const nameInput = page.locator('dialog .custom-name');
  await nameInput.waitFor();
  check(await nameInput.inputValue() === NAME, '이름 칸: ' + await nameInput.inputValue());
  check((await page.locator('dialog .modal-head').textContent()).includes('1 / 2'), '1/2 단계가 아닙니다');
  await nameInput.fill('레그 프레스');
  check(await page.locator('dialog .custom-next').isDisabled(), '카탈로그와 같은 이름인데 다음을 누를 수 있습니다');
  check((await page.locator('dialog .custom-name-problem').textContent()).includes('이미 있는 운동'), '같은 이름이라는 말이 없습니다');
  await nameInput.fill(NAME);
  check(!await page.locator('dialog .custom-next').isDisabled(), '이름을 고쳤는데 다음이 막혀 있습니다');
  await page.locator('dialog .custom-next').click();

  // 2/2 가장 비슷한 운동 — 부위 칩 · 묶음 목록 · "잘 모르겠습니다"
  await page.locator('dialog .custom-unsure').waitFor();
  check((await page.locator('dialog .modal-head h3').textContent()).trim() === '가장 비슷한 운동을 하나 골라 주세요', '2단계 제목');
  check(await page.locator('dialog .add-lift-regions .chip').count() >= 6, '부위 칩이 없습니다');
  check(await page.locator('dialog .add-lift-group').count() >= 5, '부위 묶음이 없습니다');
  check(await page.locator('dialog .custom-create').count() === 0, '비슷한 운동 고르기에 "직접 추가하기"가 있습니다');
  await threeShots(page, shot, '3-step2');
  // 잘 모르겠습니다 — 부위 · 기구만(복근은 바벨 · 덤벨이 없다)
  await page.locator('dialog .custom-unsure').click();
  await page.locator('dialog .custom-regions .chip', { hasText: '복근' }).click();
  check(await page.locator('dialog .custom-implements .chip', { hasText: '바벨' }).isDisabled(), '복근에 바벨을 고를 수 있습니다');
  await page.locator('dialog .custom-regions .chip', { hasText: '등' }).click();
  await page.locator('dialog .custom-implements .chip', { hasText: '머신' }).click();
  check(!await page.locator('dialog .custom-unsure-next').isDisabled(), '부위 · 기구를 골랐는데 다음이 막혀 있습니다');
  await threeShots(page, shot, '3b-unsure');
  await page.locator('dialog .custom-back', { hasText: '목록에서 고르기' }).click();
  await page.locator('dialog .custom-base-search').fill('리버스 펙덱');
  await page.locator('dialog .add-lift-row', { hasText: /^리버스 펙덱/ }).first().click();

  // 확인 — 무엇을 물려받는지 한 줄, 리버스 펙덱 기록도 없으니 처음 무게를 한 번 묻는다
  check((await page.locator('dialog .custom-inherit').textContent()).trim() === '기록 · 무게 계산은 ‘리버스 펙덱’처럼 합니다', '물려받는 줄: ' + await page.locator('dialog .custom-inherit').textContent());
  check(await page.locator('dialog .custom-start').count() === 1, '처음 무게를 묻지 않습니다');
  await page.locator('dialog .custom-start').fill('25');
  await threeShots(page, shot, '3c-confirm');
  await page.locator('dialog .custom-save').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // 오늘 목록에 — 끼운 운동처럼
  const row = page.locator('.plan-row', { has: page.locator('.name', { hasText: NAME }) });
  check(await row.count() === 1, '만든 운동이 오늘 목록에 없습니다');
  const mine = (await saved(page)).customExercises || [];
  check(mine.length === 1 && mine[0].baseId === 'reverse-pec-deck' && /^custom-/.test(mine[0].id) && mine[0].startKg === 25, '저장: ' + JSON.stringify(mine));
  await row.scrollIntoViewIfNeeded();
  await threeShots(page, shot, '4-today');
  await liftFirst(page, NAME);
  check((await page.locator('.plan-row .name').first().textContent()).includes(NAME), '맨 앞으로 안 옮겨졌습니다');

  // 두 세트 — 처음 무게는 물어 둔 25kg, 그림은 리버스 펙덱에 "비슷한 동작"
  await startWorkout(page);
  check((await page.locator('#solo-stage .stage-name').textContent()).trim() === NAME, '운동 화면 이름: ' + await page.locator('#solo-stage .stage-name').textContent());
  const kg = await page.evaluate(() => { const box = document.getElementById('stage-in-weight'); return box ? String(box.value || box.textContent).trim() : ''; });
  check(/^25(\.0)?/.test(kg), '처음 무게가 25kg이 아닙니다: ' + kg);
  check(await page.locator('#solo-stage .alike-tag').count() === 1, '그림에 "비슷한 동작"이 없습니다');
  await threeShots(page, shot, '5-solo');
  await page.locator('#solo-stage .stage-pic').click();
  check((await page.locator('dialog .modal-head h3').textContent()).trim() === NAME, '동작 보기 제목');
  check((await page.locator('dialog').textContent()).includes('비슷한 동작'), '동작 보기에 "비슷한 동작"이 없습니다');
  check(await page.locator('dialog .guide-listen').count() === 0, '이름 녹음이 없는 운동에 "코치 목소리로 설명 듣기"가 있습니다');
  await threeShots(page, shot, '5b-demo');
  await page.locator('dialog .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await doneSet(page);
  await skipRest(page);
  await doneSet(page);
  const sets = ((await saved(page)).todaySets || []).filter((set) => set.exerciseId === mine[0].id);
  check(sets.length === 2 && sets.every((set) => set.weightKg === 25), '두 세트: ' + JSON.stringify(sets));
  await finishToday(page);

  // 기록 — 그 이름으로
  await tab(page, '기록');
  check((await page.locator('.history-row').first().textContent()).includes(NAME), '기록에 이름이 없습니다: ' + await page.locator('.history-row').first().textContent());
  await page.locator('.history-row').first().click();
  check((await page.locator('dialog .history-lift b').first().textContent()).trim() === NAME, '그날 기록 첫 운동: ' + await page.locator('dialog .history-lift b').first().textContent());
  await threeShots(page, shot, '6-record');
  await page.locator('dialog .modal-close').click();

  // 다음 날 — 종목 추가에서 이름으로 찾으면 만든 운동이 나오고, 하면 "지난번"
  await page.clock.setSystemTime(new Date('2026-11-20T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  await openAddLift(page);
  await page.locator('dialog input[type=search]').fill('리어델트');
  await page.locator('dialog .add-lift-row', { hasText: NAME }).first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await liftFirst(page, NAME);
  await startWorkout(page);
  const last = (await page.locator('#solo-stage .last-time').textContent()).trim();
  check(/^지난번 25kg × \d+회 · 11월 18일$/.test(last), '지난번 줄: ' + last);
  await doneSet(page);
  await finishToday(page);

  // 내 정보 › 내가 만든 운동 — 이름 · 비슷한 운동
  await tab(page, '내 정보');
  const card = page.locator('.custom-list');
  check(await card.count() === 1, '내 정보에 내가 만든 운동이 없습니다');
  check((await card.textContent()).includes(NAME) && (await card.textContent()).includes('비슷한 운동: 리버스 펙덱'), '카드: ' + await card.textContent());
  await card.scrollIntoViewIfNeeded();
  await threeShots(page, shot, '7-mine');

  // 이름 바꾸기 — 지난 기록도 새 이름
  await card.locator('.custom-row').first().click();
  await page.locator('dialog .custom-rename').click();
  await page.locator('dialog .custom-name').fill(RENAMED);
  await page.locator('dialog .custom-rename-save').click();
  await tab(page, '기록');
  const days = await page.locator('.history-row').allTextContents();
  check(days.filter((text) => text.includes(RENAMED)).length === 2 && !days.some((text) => text.includes(NAME)), '이름을 바꿨는데 기록: ' + days.join(' / '));

  // 지우기 — 기록이 있어 목록에서만 뺀다. 기록은 그 이름 그대로, 카드는 사라진다
  await tab(page, '내 정보');
  await page.locator('.custom-list .custom-row').first().click();
  check((await page.locator('dialog .custom-delete').textContent()).includes('기록은 남기고 목록에서만 뺍니다'), '지우기 줄');
  await page.locator('dialog .custom-delete').click();
  check((await page.locator('dialog .custom-delete-note').textContent()).includes('기록은 남기고 목록에서만 뺍니다'), '지우기 확인 글');
  await threeShots(page, shot, '8-delete');
  await page.locator('dialog .custom-delete-go').click();
  check(await page.locator('.custom-list').count() === 0, '다 지웠는데 내가 만든 운동 카드가 있습니다');
  await tab(page, '기록');
  check((await page.locator('.history-row').allTextContents()).filter((text) => text.includes(RENAMED)).length === 2, '지웠더니 기록에서 이름이 사라졌습니다');
  const kept = (await saved(page)).customExercises || [];
  check(kept.length === 1 && kept[0].hidden === true && kept[0].name === RENAMED, '정의가 남지 않았습니다: ' + JSON.stringify(kept));

  // 다음 운동 날 — 종목 추가에는 안 나온다(직접 추가하기는 그대로 있다)
  await page.clock.setSystemTime(new Date('2026-11-22T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  await openAddLift(page);
  await page.locator('dialog input[type=search]').fill('리어델트 펙덱');
  check(await page.locator('dialog .add-lift-row', { hasText: RENAMED }).count() === 0, '지운 운동이 종목 추가에 나옵니다');
  check(await page.locator('dialog .custom-create').count() === 1, '"직접 추가하기"가 없습니다');
}

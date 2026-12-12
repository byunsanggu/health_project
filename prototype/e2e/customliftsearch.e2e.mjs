// 운동 직접 추가하기 — 찾기가 먼저. 줄임말("벤치" · "랫풀" · "데드")로 그 종목이 맨 위에 오고, 있는 운동과 아주 가까운 이름을
//   직접 추가하려 하면 먼저 "혹시 이 운동인가요?"를 묻는다(맞으면 그 운동을 넣는다 · 아니면 새로 만든다). 바꾸기 창에도 이름으로
//   찾기와 "직접 추가하기"가 있다.
import { check, onboard, openAddLift, stageMenu, startWorkout, threeShots, todayDetail } from './lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-18T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  // 상체 날에는 벤치프레스가 이미 오늘 목록에 있다(종목 추가에서 빠진다) — 하체 날로 바꿔 찾는다
  await todayDetail(page);
  await page.locator('.day-switch').click();
  await page.locator('dialog .day-row', { hasText: '하체' }).first().click();
  await page.waitForFunction(() => !document.querySelector('dialog')?.open);

  await openAddLift(page);
  const search = page.locator('dialog input[type=search]');
  const first = async () => ((await page.locator('dialog .add-lift-row .name').first().textContent()) || '').trim();
  for (const [query, name] of [['벤치', '바벨 벤치프레스'], ['랫풀', '랫 풀다운'], ['데드', '컨벤셔널 데드리프트'], ['사레레', '레터럴 레이즈'], ['턱걸이', '풀업'], ['덤벨컬', '덤벨 컬']]) {
    await search.fill(query);
    check(await first() === name, `"${query}"의 맨 위가 ${name}이 아닙니다: ${await first()}`);
    check(await page.locator('dialog .custom-create').count() === 1, `"${query}" — 찾은 것이 있어도 "직접 추가하기"가 맨 아래에 있어야 합니다`);
  }
  await search.fill('벤치');
  await threeShots(page, shot, '1-alias');

  // 아주 가까운 이름(벤치 프레스)을 직접 추가하려 하면 — 혹시 이 운동인가요?
  await search.fill('벤치 프레스');
  await page.locator('dialog .custom-create').click();
  check((await page.locator('dialog .modal-head h3').textContent()).trim() === '혹시 이 운동인가요?', '혹시 이 운동인가요?를 묻지 않습니다');
  const near = (await page.locator('dialog .custom-similar-row .name').allTextContents()).map((text) => text.trim());
  check(near.length >= 1 && near.length <= 3 && near.includes('바벨 벤치프레스'), '가까운 운동: ' + near.join(', '));
  check(await page.locator('dialog .custom-new').count() === 1, '"아니요, 새로 만들겠습니다"가 없습니다');
  await threeShots(page, shot, '2-similar');
  // 아니요 → 1/2 이름 단계로
  await page.locator('dialog .custom-new').click();
  check(await page.locator('dialog .custom-name').inputValue() === '벤치 프레스', '이름 칸: ' + await page.locator('dialog .custom-name').inputValue());
  // 다시 — 이번엔 맞다고 고른다: 그 운동이 오늘 목록에 들어간다(새로 만들지 않는다)
  await page.locator('dialog .modal-close').click();
  await openAddLift(page);
  await search.fill('벤치 프레스');
  await page.locator('dialog .custom-create').click();
  await page.locator('dialog .custom-similar-row', { hasText: '바벨 벤치프레스' }).click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(await page.locator('.plan-row .name', { hasText: '바벨 벤치프레스' }).count() === 1, '고른 운동이 오늘 목록에 없습니다');
  const made = await page.evaluate(() => (JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').settings || {}).customExercises || []);
  check(made.length === 0, '있는 운동을 골랐는데 새 운동이 생겼습니다: ' + JSON.stringify(made));

  // 바꾸기 창 — 이름으로 찾기, 없는 이름이면 "직접 추가하기"로 만들어 그걸로 바꾼다
  await startWorkout(page);
  await stageMenu(page, '다른 운동으로 바꾸기');
  await page.locator('dialog .swap-search').fill('해머 스트렝스 레그프레스');
  check(await page.locator('dialog .swap-found .custom-create').count() === 1, '바꾸기 창에 "직접 추가하기"가 없습니다');
  await threeShots(page, shot, '3-swap-search');
  await page.locator('dialog .swap-found .custom-create').click();
  await page.locator('dialog .custom-next').click();
  await page.locator('dialog .custom-base-search').fill('레그프레스');
  await page.locator('dialog .add-lift-row', { hasText: /^레그프레스/ }).first().click();
  check((await page.locator('dialog .custom-save').textContent()).trim() === '이걸로 바꾸기', '바꾸기 창에서 만든 운동의 버튼: ' + await page.locator('dialog .custom-save').textContent());
  await page.locator('dialog .custom-save').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check((await page.locator('#solo-stage .stage-name').textContent()).trim() === '해머 스트렝스 레그프레스', '바꾼 운동: ' + await page.locator('#solo-stage .stage-name').textContent());
}

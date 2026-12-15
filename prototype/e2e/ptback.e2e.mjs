// PT에서 되돌아가기 · 운동 안의 목록.
//   · "다음 ›"으로 세트를 건너뛰면 아래에 "1세트 건너뜀 · 되돌리기", 이름 왼쪽에 조용한 "‹ 이전" — 누르면 건너뛴 세트가 지금 세트로 돌아온다.
//   · 건너뛴 것이 없고 지금 운동에 끝낸 세트가 있으면 그 세트로(prevset.e2e). 없으면 "‹ 이전"은 앞 운동으로 — 남은 세트가 있으면
//     그 세트부터, 다 했으면 그 운동의 세트 고치기(한 세트를 다시 열지 않는다).
//     건너뛴 뒤에 세트를 끝냈으면 건너뛴 것을 되살리지 않는다(끝낸 세트를 말없이 지우지 않게). 세는 중에는 없다. 아래 버튼은 셋 그대로.
//   · "‹ 목록"은 오늘 화면으로 나가지 않고 운동 안의 목록 창 — 나가는 길은 그 창의 "오늘 화면으로 나가기".
import { begin, check, choosePt, focusPhase, onboard, ptGo, restGuideOff, runUntil, skipPrep, skipWarm } from './lib.mjs';

const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

async function untilRep(page) {
  for (let i = 0; i < 240; i += 1) {
    if (/^\d+$/.test(await text(page, '#focus-num'))) return;
    await page.clock.runFor(500);
  }
  throw new Error('세기가 시작되지 않았습니다');
}

/** 390 밝게 · 어둡게 */
async function both(page, shot, name) {
  await shot(name + '-390-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(name + '-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
}

async function dockCount(page) {
  return page.locator('#focus .focus-dock button').count();
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') }); // 월요일
  await page.goto(url);
  await onboard(page, { days: 4 });
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep');
  await skipPrep(page);
  if (await runUntil(page, ['warm', 'count']) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  const first = await text(page, '#focus .focus-name-text');
  // 첫 운동 · 건너뛴 것 없음 — 돌아갈 곳이 없다
  check(await page.locator('#focus .focus-prev').count() === 0, '첫 운동인데 "‹ 이전"이 있습니다');
  const docks = await dockCount(page);
  const setLabel = await text(page, '#focus .focus-sets-open');

  // 1) 다음 › — 아래에 "1세트 건너뜀 · 되돌리기", 이름 왼쪽에 "‹ 이전"(아래 버튼 줄은 셋 그대로)
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(200);
  check(await text(page, '#pt-toast span') === '1세트 건너뜀', '건너뛴 안내: ' + await text(page, '#pt-toast'));
  check(await text(page, '#pt-toast .undo-btn') === '되돌리기', '건너뛴 안내에 되돌리기가 없습니다');
  await both(page, shot, '1-skip-toast');
  const prev = page.locator('#focus .focus-prev');
  check(await prev.count() === 1 && (await prev.textContent()).trim() === '‹ 이전', '건너뛴 뒤에 "‹ 이전"이 없습니다');
  check((await prev.getAttribute('aria-label')) === '건너뛴 1세트 되돌리기', '"‹ 이전"이 무엇을 하는지: ' + await prev.getAttribute('aria-label'));
  check(await dockCount(page) === docks, '아래 버튼 줄이 늘었습니다: ' + docks + ' → ' + await dockCount(page));
  // 이름과 같은 줄, 이름 왼쪽
  const prevBox = await prev.boundingBox();
  const nameBox = await page.locator('#focus .focus-name-text').boundingBox();
  check(prevBox.x + prevBox.width <= nameBox.x + 1 && Math.abs((prevBox.y + prevBox.height / 2) - (nameBox.y + nameBox.height / 2)) < 16, '"‹ 이전"이 이름 왼쪽에 없습니다');
  await page.clock.runFor(6000); // 안내가 사라진 뒤 — "‹ 이전"은 남는다
  check(await page.locator('#pt-toast').count() === 0, '안내가 사라지지 않았습니다');
  check(await prev.count() === 1, '안내가 사라지니 "‹ 이전"도 사라졌습니다');
  await both(page, shot, '2-prev-after-skip');

  // 2) ‹ 이전 — 건너뛴 세트가 지금 세트로
  await prev.click();
  await page.clock.runFor(300);
  check(await text(page, '#focus .focus-sets-open') === setLabel, '되돌렸는데 세트가 그대로가 아닙니다: ' + setLabel + ' → ' + await text(page, '#focus .focus-sets-open'));
  check(await page.locator('#focus .focus-prev').count() === 0, '되돌린 뒤에도 "‹ 이전"이 남았습니다');

  // 3) 세는 중에는 없다 → 한 세트 하고 쉬는 동안 "다음 운동 ›"(남은 세트 건너뛰기) → 다음 운동 첫 세트까지 끝내면
  //    건너뛴 것은 되살리지 않고 "‹ 이전"은 방금 끝낸 1세트로. 그 1세트로 돌아가면(끝낸 세트가 없다) 앞 운동(다 했다)의 세트 고치기
  await untilRep(page);
  check(await page.locator('#focus .focus-prev').count() === 0, '세는 중인데 "‹ 이전"이 있습니다');
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 });
  await page.locator('#focus .focus-skip').click(); // 다음 운동 ›
  await page.clock.runFor(300);
  check(/남은 \d세트 건너뜀$/.test(await text(page, '#pt-toast span')), '남은 세트 건너뛴 안내: ' + await text(page, '#pt-toast'));
  check((await page.locator('#focus .focus-prev').getAttribute('aria-label')).startsWith('건너뛴 남은'), '"‹ 이전"이 건너뛴 세트를 가리키지 않습니다');
  await ptGo(page, '다음 운동 시작');
  if (await runUntil(page, ['warm', 'count'], { maxMs: 60000, stepMs: 500 }) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  const second = await text(page, '#focus .focus-name-text');
  check(second !== first, '다음 운동으로 넘어가지 않았습니다');
  await untilRep(page);
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 });
  const back = page.locator('#focus .focus-prev');
  check((await back.getAttribute('aria-label')) === '1세트로 돌아가기', '쉬는 중 "‹ 이전": ' + await back.getAttribute('aria-label'));
  await back.click();
  await page.clock.runFor(300);
  check(await focusPhase(page) === 'count' && await text(page, '#focus .focus-name-text') === second, '1세트로 돌아가지 않았습니다');
  check((await back.getAttribute('aria-label')) === '이전 운동 ' + first + ' — 한 세트 고치기', '앞 운동 "‹ 이전": ' + await back.getAttribute('aria-label'));
  await back.click();
  await page.locator('#focus .pt-sets').waitFor();
  check(await text(page, '#focus .focus-pos') === '지난 운동 고치기' && await text(page, '#focus .focus-name-text') === first, '앞 운동 세트 고치기가 아닙니다');
  check(await page.locator('#focus .pt-sets .pt-set-chip.done').count() === 1 && await page.locator('#focus .pt-sets .pt-set-chip:not(.done)').count() === 0,
    '앞 운동의 끝낸 세트가 그대로가 아닙니다');
  await both(page, shot, '3-prev-fix');
  await page.locator('#focus .pt-sets .focus-fix').click();
  check(await text(page, '#focus .focus-name-text') === second, '확인 뒤 지금 운동으로 돌아오지 않았습니다');

  // 4) ‹ 목록 — 운동 안의 목록 창(오늘 화면으로 나가지 않는다). 남은 운동을 누르면 그 운동으로, 그다음 "‹ 이전"은 남은 세트가 있는 앞 운동으로
  await page.locator('#focus .focus-back').click();
  await page.locator('dialog[open] .focus-list').waitFor();
  check(await focusPhase(page) === 'count', '"‹ 목록"을 눌렀는데 운동 화면을 떠났습니다');
  check(await text(page, 'dialog[open] .focus-list-leave') === '오늘 화면으로 나가기', '목록 창에 나가는 길이 없습니다');
  const states = (await page.locator('dialog[open] .focus-list-state').allTextContents()).map((t) => t.trim());
  check(states[0] === '완료' && states[1] === '지금' && states.slice(2).every((s) => s === '남음'), '목록 상태: ' + states.join(' · '));
  await both(page, shot, '4-list-sheet');
  const third = (await page.locator('dialog[open] .focus-list-row').nth(2).locator('.name').textContent()).trim();
  await page.locator('dialog[open] .focus-list-row').nth(2).click();
  await page.clock.runFor(300);
  if (await focusPhase(page) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  check(await text(page, '#focus .focus-name-text') === third, '목록에서 고른 운동으로 가지 않았습니다');
  const toSecond = page.locator('#focus .focus-prev');
  check((await toSecond.getAttribute('aria-label')).startsWith('이전 운동 ' + second), '"‹ 이전"이 남은 세트가 있는 앞 운동을 가리키지 않습니다: ' + await toSecond.getAttribute('aria-label'));
  await toSecond.click();
  await page.clock.runFor(300);
  check(await text(page, '#focus .focus-name-text') === second, '"‹ 이전"이 앞 운동으로 가지 않았습니다');

  // 5) 오늘 화면으로 나가기 — PT는 멈추고, 오늘 화면의 "이어서 하기"
  await page.locator('#focus .focus-back').click();
  await page.locator('dialog[open] .focus-list-leave').click();
  check(await focusPhase(page) === null, '나가기를 눌렀는데 PT 화면이 남았습니다');
  check((await text(page, '.start-cta')).startsWith('이어서 하기'), '나간 뒤 버튼: ' + await text(page, '.start-cta'));
}

// "‹ 이전" — 같은 운동의 앞 세트로 돌아가기(PT · 혼자). "전 세트로 가는 방법 추가 안 했어?"
//   · 1세트를 끝내고 쉬는 중에 "‹ 이전" → 휴식은 지우고 1세트가 다시 지금 세트(무게는 적었던 그대로), 기록은 빠진다.
//     아래 "1세트를 다시 합니다 · 되돌리기" — 되돌리기는 같은 기록을 같은 자리에, 쉬던 중이었으면 남은 휴식도 되살린다.
//   · 두 세트를 끝내고 "‹ 이전" 두 번 → 2세트 → 1세트.
//   · 방금 건너뛴 세트가 있으면 그것이 먼저. 지금 운동에 끝낸 세트가 없으면 앞 운동으로(전과 같다).
//   · 새 버튼은 없다 — "‹ 이전"은 이름 왼쪽 그 자리, 아래 버튼 줄은 셋 그대로.
//   · PT 쉬는 화면의 휴식 숫자에 −30초 · +30초. −30초는 30초 안쪽이 남았으면 휴식을 끝낸다.
//   · 세트 띠 — 이름 아래 이 운동의 세트 전부(끝낸 · 지금 · 남은). 세트를 끝내면 칸이 바뀌고, 칸을 누르면 그 세트 고치기
//     (PT는 세트 고치기 칸, 혼자는 자세히의 세트 표 그 줄 — 끝낸 칸 · 지금 칸 모두). "‹ 이전"도 띠를 바꾼다.
import { begin, check, choosePt, doneSet, focusPhase, freshStorage, onboard, ptGo, restGuideOff, runUntil, setChips, skipPrep, skipRest, skipWarm, startWorkout } from './lib.mjs';

const settings = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').settings || {}));
const saved = async (page) => (await settings(page)).todaySets || [];
/** 저장소의 오늘 기록(동기화 · 백업이 읽는 것)의 세트 — 지운 것으로 적힌 기록은 빼고 */
const stored = (page) => page.evaluate(() => {
  const all = JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').sessions || [];
  const day = all.filter((item) => !item.deleted && item.date === '2026-12-07')[0];
  return day ? day.sets.length : 0;
});
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const aria = (page, selector) => page.locator(selector).first().getAttribute('aria-label');
const seconds = (clock) => { const [m, s] = clock.split(':').map(Number); return m * 60 + s; };

async function untilRep(page) {
  for (let i = 0; i < 240; i += 1) {
    if (/^\d+$/.test(await text(page, '#focus-num'))) return;
    await page.clock.runFor(500);
  }
  throw new Error('세기가 시작되지 않았습니다');
}

/** PT가 끝까지 세고 쉬는 화면이 될 때까지 — 일찍 끊으면 엔진이 "여기까지"로 남은 세트를 뺀다 */
async function fullSet(page) {
  await runUntil(page, 'rest', { maxMs: 180000, stepMs: 1000 });
  await page.clock.runFor(300);
}

/** 390 밝게 · 어둡게 · 360 */
async function three(page, shot, name) {
  await shot(name + '-390-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(name + '-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.clock.runFor(100);
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.runFor(100);
}

/** 숫자 칸에 친다(누르면 지금 값이 골라져 있다) */
async function typeInto(page, field, value) {
  await field.click();
  await page.clock.runFor(50);
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
  await page.clock.runFor(400);
}

async function pt(page, shot) {
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') }); // 월요일
  await page.goto(page.__url);
  await onboard(page, { days: 4 });
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep');
  await skipPrep(page);
  if (await runUntil(page, ['warm', 'count']) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  const first = await text(page, '#focus .focus-name-text');
  const docks = await page.locator('#focus .focus-dock button').count();
  check(await page.locator('#focus .focus-prev').count() === 0, '첫 운동 1세트 전인데 "‹ 이전"이 있습니다');
  // 세트 띠 — 이 운동의 세트 전부, 1세트가 지금
  const strip0 = await setChips(page);
  check(strip0 && strip0.total >= 3 && strip0.states === ['now'].concat(Array(strip0.total - 1).fill('next')).join(' '), '처음 세트 띠: ' + JSON.stringify(strip0));
  await three(page, shot, 'pt-0-ready-strip');

  // 1세트 무게를 바꿔 두고 끝낸다 — 돌아가면 이 무게가 채워져 있어야 한다
  const weight = page.locator('#focus .pt-weight-input');
  const kg = Number(await weight.inputValue()) + 5;
  await typeInto(page, weight, String(kg));
  check(Number(await weight.inputValue()) === kg, '1세트 무게가 안 바뀌었습니다');
  await untilRep(page);
  check(await page.locator('#focus .focus-prev').count() === 0, '세는 중인데 "‹ 이전"이 있습니다');
  await fullSet(page);
  const one = await saved(page);
  check(one.length === 1 && one[0].weightKg === kg, '1세트 기록: ' + JSON.stringify(one));
  // 세트 띠 — 1세트는 끝낸 칸(한 숫자), 2세트가 지금
  const strip1 = await setChips(page);
  check(strip1.states === ['done', 'now'].concat(Array(strip1.total - 2).fill('next')).join(' ') && strip1.texts[0] === kg + '×' + one[0].reps,
    '1세트 뒤 세트 띠: ' + JSON.stringify(strip1));
  // 지금 칸을 누르면 그 세트(2세트) 고치기 · 끝낸 칸을 누르면 1세트가 골라진다
  await page.locator('#focus .set-chip.now').click();
  await page.locator('#focus .pt-sets').waitFor();
  check(await page.locator('#focus .pt-sets .pt-set-chip.picked', { hasText: '2세트' }).count() === 1, '지금 칸을 눌렀는데 2세트 고치기가 아닙니다');
  await page.locator('#focus button.set-chip.done').first().click();
  await page.locator('#focus .pt-sets').waitFor();
  check(await page.locator('#focus .pt-sets .pt-set-chip.picked', { hasText: '1세트' }).count() === 1, '끝낸 칸을 눌렀는데 1세트 고치기가 아닙니다');
  await page.locator('#focus .pt-sets .focus-fix').click();
  check(await page.locator('#focus .pt-sets').count() === 0 && await focusPhase(page) === 'rest', '세트 고치기를 닫았는데 쉬는 화면이 아닙니다');

  // 쉬는 화면 — 휴식 숫자에 −30초 · +30초(배지 안). −30초를 누르면 30초 준다
  const less = page.locator('#focus .focus-badge .focus-chip.rest-less');
  const more = page.locator('#focus .focus-badge .focus-chip.rest-more');
  check(await less.count() === 1 && (await less.textContent()).trim() === '−30초', '휴식 숫자에 −30초가 없습니다');
  check(await more.count() === 1 && (await more.textContent()).trim() === '+30초', '휴식 숫자에 +30초가 없습니다');
  const lessBox = await less.boundingBox();
  const moreBox = await more.boundingBox();
  check(lessBox.x + lessBox.width <= moreBox.x + 1 && Math.abs(lessBox.y - moreBox.y) < 4, '−30초가 +30초 왼쪽에 나란히 있지 않습니다');
  check(await page.locator('#focus .focus-dock button').count() === docks, '아래 버튼 줄이 늘었습니다');
  await three(page, shot, 'pt-1-rest-chips');
  const left0 = seconds(await text(page, '#focus-rest-time'));
  await less.click();
  await page.clock.runFor(300);
  const left1 = seconds(await text(page, '#focus-rest-time'));
  check(left1 <= left0 - 29 && left1 >= left0 - 31, `−30초: ${left0} → ${left1}`);
  await more.click();
  await page.clock.runFor(300);
  check(Math.abs(seconds(await text(page, '#focus-rest-time')) - left0) <= 1, '+30초가 30초를 되돌리지 않았습니다');

  // ‹ 이전 — 쉬는 중이면 방금 끝낸 1세트로. 휴식은 지우고, 기록은 빠지고, 무게는 적었던 그대로
  const prev = page.locator('#focus .focus-prev');
  check(await prev.count() === 1 && (await prev.textContent()).trim() === '‹ 이전', '쉬는 중에 "‹ 이전"이 없습니다');
  check(await prev.getAttribute('aria-label') === '1세트로 돌아가기', '"‹ 이전"이 무엇을 하는지: ' + await prev.getAttribute('aria-label'));
  const restLeft = seconds(await text(page, '#focus-rest-time'));
  await prev.click();
  await page.clock.runFor(300);
  check(await focusPhase(page) === 'count', '1세트로 돌아가지 않았습니다: ' + await focusPhase(page));
  check((await setChips(page)).label.startsWith('1세트 /'), '지금 세트가 1세트가 아닙니다: ' + (await setChips(page)).label);
  check(Number(await weight.inputValue()) === kg, '1세트 무게가 적었던 그대로가 아닙니다: ' + await weight.inputValue());
  check((await saved(page)).length === 0, '1세트 기록이 남았습니다');
  check(await stored(page) === 0, '저장소의 오늘 기록에 1세트가 남았습니다(동기화 · 백업)');
  check((await setChips(page)).states === strip0.states, '"‹ 이전" 뒤 세트 띠가 처음 그대로가 아닙니다: ' + (await setChips(page)).states);
  check(await text(page, '#pt-toast span') === '1세트를 다시 합니다' && await text(page, '#pt-toast .undo-btn') === '되돌리기', '안내: ' + await text(page, '#pt-toast'));
  check(await page.locator('#focus .focus-dock button').count() === docks, '아래 버튼 줄이 늘었습니다');
  await three(page, shot, 'pt-2-back-toast');

  // 되돌리기 — 같은 기록을 같은 자리에, 남은 휴식도
  await page.locator('#pt-toast .undo-btn').click();
  await page.clock.runFor(300);
  check(JSON.stringify(await saved(page)) === JSON.stringify(one), '되살린 기록이 같지 않습니다: ' + JSON.stringify(await saved(page)));
  check(await stored(page) === 1, '되살린 1세트가 저장소의 오늘 기록에 없습니다');
  check(await focusPhase(page) === 'rest', '되돌렸는데 쉬는 화면이 아닙니다');
  check(Math.abs(seconds(await text(page, '#focus-rest-time')) - restLeft) <= 2, '남은 휴식이 그대로가 아닙니다');

  // 두 세트를 끝내고 "‹ 이전" 두 번 → 2세트 → 1세트
  await ptGo(page, '다음 세트 시작');
  await fullSet(page);
  check((await saved(page)).length === 2, '2세트 기록이 없습니다');
  check(await prev.getAttribute('aria-label') === '2세트로 돌아가기', '두 번째 "‹ 이전": ' + await prev.getAttribute('aria-label'));
  check((await setChips(page)).states.startsWith('done done now'), '두 세트 뒤 세트 띠: ' + (await setChips(page)).states);
  await prev.click();
  await page.clock.runFor(300);
  check((await setChips(page)).states.startsWith('done now next'), '2세트로 돌아간 뒤 세트 띠: ' + (await setChips(page)).states);
  check((await setChips(page)).label.startsWith('2세트 /') && (await saved(page)).length === 1 && await stored(page) === 1, '2세트로 돌아가지 않았습니다');
  check(await prev.getAttribute('aria-label') === '1세트로 돌아가기', '한 번 더 "‹ 이전": ' + await prev.getAttribute('aria-label'));
  await prev.click();
  await page.clock.runFor(300);
  check((await setChips(page)).label.startsWith('1세트 /') && (await saved(page)).length === 0, '1세트로 돌아가지 않았습니다');

  // 방금 건너뛴 세트가 먼저 — 1세트를 끝내고 2세트를 "다음 ›"으로 건너뛰면 "‹ 이전"은 건너뛴 2세트를 되살린다
  await fullSet(page);
  await ptGo(page, '다음 세트 시작');
  await runUntil(page, 'count', { maxMs: 5000, stepMs: 250 });
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(300);
  check(await text(page, '#pt-toast span') === '2세트 건너뜀', '건너뛴 안내: ' + await text(page, '#pt-toast'));
  check(await prev.getAttribute('aria-label') === '건너뛴 2세트 되돌리기', '건너뛴 세트가 먼저가 아닙니다: ' + await prev.getAttribute('aria-label'));
  await prev.click();
  await page.clock.runFor(300);
  check((await setChips(page)).label.startsWith('2세트 /'), '건너뛴 2세트가 돌아오지 않았습니다');
  check(await prev.getAttribute('aria-label') === '1세트로 돌아가기', '되살린 뒤 "‹ 이전": ' + await prev.getAttribute('aria-label'));

  // 지금 운동에 끝낸 세트가 없으면 앞 운동으로 — 목록에서 셋째 운동으로 가면 "‹ 이전"은 앞 운동(남은 세트부터)
  await page.locator('#focus .focus-back').click();
  await page.locator('dialog[open] .focus-list').waitFor();
  const target = page.locator('dialog[open] .focus-list-row').nth(2);
  const third = (await target.locator('.name').textContent()).trim();
  const second = (await page.locator('dialog[open] .focus-list-row').nth(1).locator('.name').textContent()).trim();
  await target.click();
  await page.clock.runFor(300);
  if (await focusPhase(page) === 'warm') { await skipWarm(page); await runUntil(page, 'count'); }
  check(await text(page, '#focus .focus-name-text') === third, '목록에서 고른 운동으로 가지 않았습니다');
  check((await prev.getAttribute('aria-label')).startsWith('이전 운동 ' + second), '끝낸 세트가 없는데 앞 운동이 아닙니다: ' + await prev.getAttribute('aria-label'));
  check(first !== third, '운동 이름이 겹칩니다');

  // −30초 — 30초 안쪽이 남았으면 휴식을 끝내고 다음 세트로
  await fullSet(page);
  for (let i = 0; i < 600 && seconds(await text(page, '#focus-rest-time')) > 25; i += 1) await page.clock.runFor(1000);
  await less.click();
  await page.clock.runFor(300);
  check(['count', 'ready'].includes(await focusPhase(page)), '30초 안쪽에서 −30초를 눌렀는데 휴식이 안 끝났습니다: ' + await focusPhase(page));
}

async function solo(page, shot) {
  await freshStorage(page, page.__url);
  await page.goto(page.__url);
  await onboard(page);
  await startWorkout(page);
  const firstLift = await text(page, '#solo-stage .stage-name');
  check(await page.locator('#solo-stage .stage-prev').count() === 0, '첫 운동 1세트 전인데 "‹ 이전"이 있습니다');

  // 1세트 횟수를 바꿔 끝낸다 → 쉬는 중 "‹ 이전" → 1세트가 다시 지금 세트, 숫자는 적었던 그대로, 기록은 빠진다
  const reps = Number(await page.locator('#stage-in-count').inputValue()) - 1;
  await typeInto(page, page.locator('#stage-in-count'), String(reps));
  const kg = Number(await page.locator('#stage-in-weight').inputValue());
  await doneSet(page);
  const one = await saved(page);
  check(one.length === 1 && one[0].reps === reps, '1세트 기록: ' + JSON.stringify(one));
  const solo1 = await setChips(page, '#solo-stage');
  check(solo1 && solo1.states === ['done', 'now'].concat(Array(solo1.total - 2).fill('next')).join(' ') && solo1.texts[0] === kg + '×' + reps,
    '혼자 1세트 뒤 세트 띠: ' + JSON.stringify(solo1));
  await three(page, shot, 'solo-0-rest-strip');
  const prev = page.locator('#solo-stage .stage-prev');
  check(await prev.getAttribute('aria-label') === '1세트로 돌아가기', '쉬는 중 "‹ 이전": ' + await prev.getAttribute('aria-label'));
  check(await page.locator('#solo-stage .undo-link').count() === 0, '"방금 기록 되돌리기"가 따로 남아 있습니다');
  await prev.click();
  check(await page.locator('#solo-stage .rest-now').count() === 0, '돌아갔는데 휴식이 돕니다');
  check((await text(page, '#solo-stage .now-done')).startsWith('1세트 완료'), '1세트로 돌아가지 않았습니다: ' + await text(page, '#solo-stage .now-done'));
  check(Number(await page.locator('#stage-in-count').inputValue()) === reps && Number(await page.locator('#stage-in-weight').inputValue()) === kg, '숫자가 적었던 그대로가 아닙니다');
  check((await saved(page)).length === 0, '1세트 기록이 남았습니다');
  check((await setChips(page, '#solo-stage')).states.startsWith('now next'), '"‹ 이전" 뒤 세트 띠: ' + (await setChips(page, '#solo-stage')).states);
  check(await text(page, '#pt-toast span') === '1세트를 다시 합니다' && await text(page, '#pt-toast .undo-btn') === '되돌리기', '안내: ' + await text(page, '#pt-toast'));
  await three(page, shot, 'solo-1-back-toast');

  // 되돌리기 — 같은 기록 · 남은 휴식
  await page.locator('#pt-toast .undo-btn').click();
  check(JSON.stringify(await saved(page)) === JSON.stringify(one), '되살린 기록이 같지 않습니다');
  check(await page.locator('#solo-stage .rest-now').count() === 1, '되돌렸는데 쉬는 화면이 아닙니다');

  // 두 세트 → 끝낸 칸을 누르면 자세히의 세트 표 그 줄(지금 세트는 그대로) → "‹ 이전" 두 번
  await doneSet(page);
  check((await saved(page)).length === 2, '2세트 기록이 없습니다');
  check((await setChips(page, '#solo-stage')).states.startsWith('done done now'), '두 세트 뒤 세트 띠: ' + (await setChips(page, '#solo-stage')).states);
  // 지금 칸을 누르면 자세히의 세트 표 그 줄(3세트) — 끝낸 칸을 누르면 1세트 줄로
  await page.locator('#solo-stage .set-chip.now').click();
  check(await page.locator('#solo-stage .detail-toggle').getAttribute('aria-expanded') === 'true', '지금 칸을 눌렀는데 세트 표가 안 열립니다');
  check(await page.locator('#solo-stage .set-strip .set-box.picked[data-set="2"]').count() === 1, '지금 칸을 눌렀는데 3세트 줄로 가지 않았습니다');
  await page.locator('#solo-stage button.set-chip.done').first().click();
  check(await page.locator('#solo-stage .detail-toggle').getAttribute('aria-expanded') === 'true', '끝낸 칸을 눌렀는데 세트 표가 안 열립니다');
  check(await page.locator('#solo-stage .set-strip .set-box.picked[data-set="0"]').count() === 1, '끝낸 칸을 눌렀는데 1세트 줄로 가지 않았습니다');
  check((await setChips(page, '#solo-stage')).states.startsWith('done done now'), '끝낸 칸을 눌렀더니 지금 세트가 바뀌었습니다');
  await page.locator('#solo-stage .detail-toggle').click();
  check(await prev.getAttribute('aria-label') === '2세트로 돌아가기', '두 번째 "‹ 이전": ' + await prev.getAttribute('aria-label'));
  await prev.click();
  check((await text(page, '#solo-stage .now-done')).startsWith('2세트 완료') && (await saved(page)).length === 1, '2세트로 돌아가지 않았습니다');
  check(await prev.getAttribute('aria-label') === '1세트로 돌아가기', '한 번 더 "‹ 이전": ' + await prev.getAttribute('aria-label'));
  await prev.click();
  check((await text(page, '#solo-stage .now-done')).startsWith('1세트 완료') && (await saved(page)).length === 0, '1세트로 돌아가지 않았습니다');

  // 끝낸 세트가 없으면 앞 운동으로 — 다음 운동으로 넘어가 첫 세트 전이면 "‹ 이전"은 앞 운동
  for (let i = 0; i < 10 && await text(page, '#solo-stage .stage-name') === firstLift; i += 1) {
    await skipRest(page);
    const go = page.locator('#solo-stage .now-done, #solo-stage .now-next').first();
    await go.click();
  }
  await skipRest(page);
  check(await text(page, '#solo-stage .stage-name') !== firstLift, '다음 운동으로 넘어가지 않았습니다');
  check(await prev.getAttribute('aria-label') === '이전 운동 ' + firstLift + (/[가-힣]$/.test(firstLift) ? '' : '') + (await prev.getAttribute('aria-label')).slice(('이전 운동 ' + firstLift).length),
    '끝낸 세트가 없는데 앞 운동이 아닙니다');
  check((await prev.getAttribute('aria-label')).startsWith('이전 운동 ' + firstLift), '끝낸 세트가 없는데 앞 운동이 아닙니다: ' + await prev.getAttribute('aria-label'));
  await shot('solo-2-next-lift');
  await prev.click();
  check(await text(page, '#solo-stage .stage-name') === firstLift, '"‹ 이전"이 앞 운동으로 가지 않았습니다');
  // 앞 운동은 다 했다 — 한 번 더 누르면 그 운동의 마지막 세트로
  const all = (await saved(page)).length;
  const last = page.locator('#solo-stage .stage-prev');
  check(/^\d세트로 돌아가기$/.test(await last.getAttribute('aria-label')), '다 한 운동에서 "‹ 이전": ' + await last.getAttribute('aria-label'));
  await last.click();
  check((await saved(page)).length === all - 1, '다 한 운동의 마지막 세트로 돌아가지 않았습니다');
}

export default async function ({ page, url, shot }) {
  page.__url = url;
  // 첫날 안내 말풍선은 다른 시험(beginnerflow)이 본다 — 여기서는 띠 · 안내를 가리지 않게 본 것으로 둔다
  await page.addInitScript(() => {
    try { localStorage.setItem('volume-coach.firstHints', JSON.stringify({ weight: true, done: true, rest: true })); } catch (err) { void err; }
  });
  await pt(page, shot);
  await solo(page, shot);
}

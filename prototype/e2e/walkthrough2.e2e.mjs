// 두 번째 걷기 점검 — 처음 온 초보(여성 · 대형 헬스장 · 주 3회)의 큰 길에 새 기능을 같이 써 본다.
//   직접 만든 운동(펙덱 리어델트) · 첫날 안내 말풍선 · 세트 띠 · ‹ 이전 · 끝 카드 · 기록 · 다음 주 "N회 → N+1회 도전" · PT 멈춤 → 오늘.
//   고친 것이 다시 생기지 않는지 본다(AUDIT-2):
//   · 첫날 안내 말풍선("숫자를 누르면 …" · "쉬는 동안 …")이 세트 띠 · 이름 · ‹ 이전 · 아래 큰 버튼을 덮지 않는다(390 · 360)
//   · 1세트를 마쳐 "‹ 이전"이 생겨도 이름 줄이 커지지 않는다 — 그림 · 숫자가 아래로 밀리지 않는다
//   · 같은 무게로 횟수를 올리는 날(지난번 8회 → 오늘 9~10회) 횟수 칸은 9부터 — 그대로 "완료"를 눌러도 못 채운 세트(남은 힘 0)로 적혀
//     다음 세트 무게가 내려가지 않는다(전: 6 → 5 → 4kg)
//   · 기록의 그날 줄 — 도움 받는 기계(어시스트 풀업)의 "도움 kg"을 든 무게에 넣지 않는다(전: 19세트 · 2톤, 요약은 1.7톤)
//   · PT를 멈추고 오늘 화면에 나오면 아래 휴식 막대(−30초 · +30초 · 바로 시작)가 없다 — 멈춘 PT를 이어 가는 길은 "이어서 하기" 하나.
//     360폭에서 "PT를 멈췄습니다" 안내가 "이어서 하기"를 덮지 않는다
//   · 쉬는 동안 바꾼 운동은 원래 운동과 한 개 — 오늘 제목 "· 6개"가 PT 화면 "1 / 6"과 같다(전: "· 7개")
//   · 끝 카드의 "쉬는 시간을 줄였습니다" 줄은 오늘 한 운동 것만
import {
  addCustomLift, begin, check, choosePt, doneSet, focusPhase, ptMenu, ptPause, restGuideOff, runUntil, setChips, skipRest, tab, walkWizard,
} from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const box = (page, selector) => page.evaluate((sel) => {
  const node = document.querySelector(sel);
  if (!node) return null;
  const r = node.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
}, selector);
const overlaps = (a, b) => Boolean(a && b && a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left);

/** 첫날 말풍선이 덮으면 안 되는 것 — 이름 · ‹ 이전 · 세트 띠 · 아래 큰 버튼 */
async function tipClear(page, where) {
  await page.waitForSelector('#first-tip');
  await page.waitForTimeout(80);
  const tip = await box(page, '#first-tip');
  for (const selector of ['#solo-stage .stage-name', '#solo-stage .stage-prev', '#solo-stage .set-chips', '#solo-stage .stage-dock']) {
    const other = await box(page, selector);
    check(!overlaps(tip, other), `${where}: 첫날 안내(${await text(page, '#first-tip .first-tip-text')})가 ${selector}을(를) 덮습니다`);
  }
}

/** 앱을 닫고(같은 주소의 다른 파일로) 저장소를 고친 뒤 그 시각으로 다시 연다 */
async function edit(page, url, when, fn, arg) {
  await page.goto(new URL('manifest.webmanifest', url).href);
  if (when) await page.clock.setSystemTime(new Date(when));
  await page.evaluate(({ key, fn, arg }) => {
    const state = JSON.parse(localStorage.getItem(key));
    (new Function('state', 'arg', fn))(state, arg);
    localStorage.setItem(key, JSON.stringify(state));
  }, { key: KEY, fn, arg });
  await page.goto(url);
  await page.waitForSelector('.tabbar [role="tab"], #focus:not([hidden])');
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
}

async function closeDay(page) {
  for (let guard = 0; guard < 80; guard += 1) {
    if (await page.locator('dialog[open]').count()) { await page.locator('dialog[open] .modal-close').first().click(); continue; }
    await skipRest(page);
    const done = page.locator('#solo-stage .now-done');
    const next = page.locator('#solo-stage .now-next');
    if (await done.count()) await done.click();
    else if (await next.count()) await next.click();
    else break;
  }
  await page.evaluate(() => { const toast = document.getElementById('pt-toast'); if (toast) toast.remove(); });
  await page.locator('#screen button.finish', { hasText: '요약' }).first().click();
  await page.locator('dialog[open]').getByRole('button', { name: '오늘 마치기' }).click();
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  await page.locator('.done-card').waitFor();
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-30T18:00:00+09:00') }); // 월
  await page.goto(url);
  await walkWizard(page, { level: '초보', sex: '여성', days: 3, weight: 57 });
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');

  /* ── 1) 첫날 — 직접 만든 운동을 넣고 시작. 말풍선은 세트 띠를 덮지 않는다 ─────────────── */
  await addCustomLift(page, { name: '펙덱 리어델트', base: '리버스 펙덱', startKg: 20 });
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  await tipClear(page, '무게 안내 · 390');
  await shot('1-tip-weight-390');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(150);
  await tipClear(page, '무게 안내 · 360');
  await shot('1-tip-weight-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  const picBefore = await box(page, '#solo-stage .stage-pic');
  await page.locator('#solo-stage .now-done').click();
  // "‹ 이전"이 생겨도 그림이 아래로 밀리지 않는다
  check(await page.locator('#solo-stage .stage-prev').count() === 1, '1세트 뒤에 "‹ 이전"이 없습니다');
  const picAfter = await box(page, '#solo-stage .stage-pic');
  check(Math.abs(picAfter.top - picBefore.top) <= 1, `‹ 이전이 생기며 그림이 ${Math.round(picAfter.top - picBefore.top)}px 밀렸습니다`);
  await tipClear(page, '쉬는 안내 · 390');
  await shot('2-tip-rest-390');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(150);
  await tipClear(page, '쉬는 안내 · 360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  await closeDay(page);

  /* ── 2) 기록의 그날 줄 — 도움 받는 기계의 "도움 kg"은 든 무게가 아니다 ──────────────── */
  // 지난 일요일에 어시스트 풀업만 두 세트(도움 45kg × 8회) + 고블릿 스쿼트 한 세트(10kg × 10회)
  await edit(page, url, null, `
    state.sessions = state.sessions.concat([{ id: 'w2-assist', date: '2026-11-29', updatedAt: '2026-11-29T10:00:00Z', sets: [
      { exerciseId: 'assisted-pull-up', weightKg: 45, reps: 8, rir: 2 }, { exerciseId: 'assisted-pull-up', weightKg: 45, reps: 8, rir: 2 },
      { exerciseId: 'goblet-squat', weightKg: 10, reps: 10, rir: 2 }] }]);
  `);
  await tab(page, '기록');
  const rows = await page.locator('.history-row .history-meta').allTextContents();
  check(rows.some((row) => row.trim() === '3세트 · 100kg'), '어시스트 풀업 날 줄이 "3세트 · 100kg"이 아닙니다: ' + rows.join(' / '));
  await tab(page, '오늘');

  /* ── 3) 다음 주 월요일 — 지난번 8회 · 오늘 9~10회면 횟수 칸도 9. 그대로 완료해도 무게가 안 내려간다 ───────── */
  await edit(page, url, '2026-12-07T18:00:00+09:00', '');
  await tab(page, '오늘');
  // 지난주 고블릿 스쿼트 6kg × 8회 → 이번 주는 같은 무게로 9~10회(오늘 카드 "3세트 · 9~10회 · 6kg")
  const plan = await text(page, '.first-card .first-plan');
  check(/^3세트 · 9~10회 · 6kg$/.test(plan), '월요일 첫 운동 줄: ' + plan);
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  const chips = await setChips(page, '#solo-stage');
  check(chips.texts.every((one) => one === '6×9'), '세트 띠가 도전과 다릅니다: ' + chips.texts.join(' '));
  check((await page.locator('#stage-in-count').evaluate((node) => String(node.value || node.textContent).trim())) === '9', '횟수 칸이 9가 아닙니다');
  await doneSet(page);
  const after = await setChips(page, '#solo-stage');
  check(after.texts[1] === '6×9', '그대로 완료했더니 다음 세트가 ' + after.texts[1] + '입니다(무게가 내려가면 안 됩니다)');
  const firstSet = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.todaySets[0], KEY);
  check(firstSet.reps === 9 && firstSet.rir > 0, '첫 세트가 못 채운 세트로 적혔습니다: ' + JSON.stringify(firstSet));
  await shot('3-challenge-prefill');
  await closeDay(page);
  // 끝 카드 — "쉬는 시간을 … 줄였습니다"는 오늘 한 운동 것만(오늘 안 한 운동에 소식이 있어도 여기서는 말하지 않는다)
  const todayNames = await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    return [...new Set(saved.settings.todaySets.map((set) => set.exerciseId))];
  }, KEY);
  await edit(page, url, null, `
    state.settings.restLearn = Object.assign({}, state.settings.restLearn, {
      'seated-dumbbell-press': { sessions: [], deltaSeconds: -30, since: '2026-12-07', news: { kind: 'shorter', seconds: 90, at: '2026-12-07', seen: false } },
      [arg]: { sessions: [], deltaSeconds: -30, since: '2026-12-07', news: { kind: 'shorter', seconds: 90, at: '2026-12-07', seen: false } },
    });
  `, todayNames[0]);
  await tab(page, '오늘');
  const learned = await page.locator('.done-card .rest-learn-text').allTextContents();
  check(learned.length === 1 && !learned[0].includes('시티드 덤벨 숄더프레스'), '끝 카드 휴식 줄이 오늘 한 운동 것만이 아닙니다: ' + learned.join(' / '));

  /* ── 4) PT — 쉬는 동안 바꾸고 멈춘 뒤 오늘 화면으로: 휴식 막대 없음 · 개수는 PT 화면과 같게 ─────────────── */
  await edit(page, url, '2026-12-09T18:00:00+09:00', '');
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep', { maxMs: 10000, stepMs: 500 });
  await ptMenu(page, '몸 풀기 건너뛰기');
  await runUntil(page, ['warm', 'count', 'ready'], { maxMs: 60000, stepMs: 1000 });
  for (let i = 0; i < 40 && await focusPhase(page) !== 'count'; i += 1) {
    const phase = await focusPhase(page);
    if (phase === 'warm' || phase === 'ready') await page.locator('#focus .focus-go').click().catch(() => {});
    await page.clock.runFor(1000);
  }
  for (let i = 0; i < 240 && !/^\d+$/.test(await text(page, '#focus-num')); i += 1) await page.clock.runFor(500);
  await page.locator('#focus .focus-go').click();
  await runUntil(page, ['rest', 'ask'], { maxMs: 60000, stepMs: 500 });
  if (await focusPhase(page) === 'ask') await page.locator('#focus .focus-feels button').nth(1).click();
  await runUntil(page, 'rest', { maxMs: 20000, stepMs: 500 });
  const ptTotal = Number(((await text(page, '#focus .progress-count')).match(/\/\s*(\d+)/) || [])[1]);
  await ptMenu(page, '다른 운동으로 바꾸기');
  await page.locator('dialog[open] .swap-row').first().click();
  await page.clock.runFor(300);
  check(Number(((await text(page, '#focus .progress-count')).match(/\/\s*(\d+)/) || [])[1]) === ptTotal, 'PT 화면 운동 수가 바꾸기 뒤 달라졌습니다');
  // 360폭에서 멈추고 나온다 — 안내가 아래 "이어서 하기"를 덮지 않는지 그 폭에서 본다
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(150);
  await ptPause(page);
  await page.locator('#focus .focus-back').click();
  await page.locator('dialog[open] .focus-list-leave').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check((await text(page, '.start-cta')).startsWith('이어서 하기'), '멈춘 PT인데 오늘 버튼이 이어서 하기가 아닙니다');
  check(await page.locator('#rest-host').isHidden(), '멈춘 PT인데 오늘 화면 아래에 휴식 막대가 있습니다: ' + await text(page, '#rest-host'));
  const todayCount = Number(((await text(page, '.today-title .today-sub')).match(/(\d+)개/) || [])[1]);
  check(todayCount === ptTotal, `오늘 제목은 ${todayCount}개 · PT 화면은 ${ptTotal}개입니다`);
  if (await page.locator('#pt-toast').count()) {
    const toast = await box(page, '#pt-toast');
    const cta = await box(page, '#screen .start-cta');
    check(!overlaps(toast, cta), '360폭에서 "PT를 멈췄습니다" 안내가 "이어서 하기"를 덮습니다');
  }
  await shot('4-pt-paused-today-360');
  await page.setViewportSize({ width: 390, height: 844 });
}

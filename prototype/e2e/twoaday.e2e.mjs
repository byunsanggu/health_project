// 하루 두 번 운동(아침 · 저녁) — "하루 운동은 한 번밖에 못 해? 아침 저녁 운동할 수도 있잖아."
//   1) 상체 · 하체 번갈아: 아침 상체 → 끝 카드의 "오늘 한 번 더 운동하기" → 다음 운동 미리 하기(하체 ①) → 두 번째 운동 중에
//      다시 켜도 그대로 → 마치면 세 번째는 없다. 기록 탭 그날 보기에 두 운동("아침 · 상체 ①" · "저녁 · 하체 ①"), 한 주 약속이
//      2 올라가고, 다음 날은 그다음 날(상체 ②).
//   2) 전신: 다음 운동 미리 하기를 고를 수 있고 겹친다는 한 줄("오전에 한 부위와 겹칩니다 · 회복이 덜 돼 …"), 두 번째로 서킷
//      (30분 · 기본 강도 · 쉬는 부위)이 되고 약속은 한 번만 센다.
//   3) 서킷 먼저: 서킷만 한 날 결과 뒤 "오늘 근력 운동도 하기"(하체 ①). 아무것도 안 했으면 돌아가기로 되돌린다.
//   4) 상체 또 하기: 아침 상체 ① → 다른 날 고르기(상체 ②는 겹친다는 한 줄 · 하체 ②는 없음) → 상체 ② 보충(4종목까지 · 2세트씩) →
//      약속은 +0, 다음 날은 그대로 하체 ①, 기록은 두 운동("아침 · 상체 ①" · "저녁 · 상체 ② 보충").
import { check, freshStorage, onboard, startWorkout, doneSet, skipRest, stageMenu, tab } from './lib.mjs';

const KEY = 'volume-coach.proto.state';

async function both(page, shot, name) {
  await shot(name + '-390');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(120);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!wide, name + ': 360px에서 옆으로 스크롤됩니다');
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
}

async function closeDialogs(page) {
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(60);
  }
}

/** 근력 운동 두 세트 하고 오늘 마치기 */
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

const promiseText = async (page) => {
  await tab(page, '기록');
  await page.locator('.streak-card .streak-count').waitFor();
  const text = (await page.locator('.streak-card .streak-count').textContent()).trim();
  await tab(page, '오늘');
  return text;
};

/** 서킷 시작 → 몸 풀기 · 근력 파트 · 자리 만들기 · 연습 건너뛰기 → 본 운동 → 그만하기(여기까지 기록) → 결과 닫기 */
async function shortCircuit(page) {
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  const next = '#focus[data-phase="circuit-ready"], #focus[data-phase="circuit-strength"], #focus[data-phase="circuit-setup"], #focus[data-phase="circuit-practice"]';
  const phase = () => page.evaluate(() => document.getElementById('focus').dataset.phase);
  await page.waitForSelector(next);
  if (await phase() === 'circuit-strength') { await page.locator('.circuit-skip').click(); await page.waitForSelector(next); }
  if (await phase() === 'circuit-setup') { await page.locator('.circuit-setup-done').click(); await page.waitForSelector('#focus[data-phase="circuit-ready"], #focus[data-phase="circuit-practice"]'); }
  if (await phase() === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  await page.clock.runFor(60000);
  await page.locator('.circuit-menu').click();
  await page.locator('dialog[open] .circuit-menu-stop').click();
  await page.locator('dialog[open] .circuit-stop').click();
  await page.waitForSelector('dialog[open] .circuit-result-score');
  await page.locator('dialog[open] .circuit-result-close').click();
  // 근력 날과 같은 끝 카드
  await page.locator('.done-card .circuit-done-line').waitFor();
}

export default async function ({ page, url, shot }) {
  /* ── 1) 상체 · 하체 번갈아(주 4회) ───────────────────── */
  await page.clock.install({ time: new Date('2026-10-19T08:00:00+09:00') }); // 월요일 아침
  await page.goto(url);
  await onboard(page, { days: 4 });
  check((await page.locator('.today-day').textContent()).includes('상체 ①'), '첫날이 상체 ①이 아닙니다');
  check(await promiseText(page) === '4번 중 0번', '처음 약속: ' + await promiseText(page));

  await strengthDay(page);
  const open = page.locator('.done-card .second-open');
  check(await open.count() === 1 && (await open.textContent()).trim() === '오늘 한 번 더 운동하기', '끝 카드에 "오늘 한 번 더 운동하기"가 없습니다');
  // "운동 더 하기"는 창 안에 줄이 있으니 카드에는 없다 — 이어서 하기는 그대로
  check(await page.locator('.done-card .done-links .closed-link', { hasText: '운동 더 하기' }).count() === 0, '창에 있는 운동 더 하기가 카드에도 있습니다');
  check(await page.locator('.done-card .closed-resume').count() === 1, '이어서 하기가 없습니다');
  // 큰 버튼을 늘리지 않는다 — 끝 카드의 채운 버튼은 없다
  check(await page.locator('.done-card .finish:not(.quiet)').count() === 0, '끝 카드에 큰 버튼이 생겼습니다');
  await both(page, shot, '1-done-card');

  // 저녁 6시 — 한 번 더
  await page.clock.setSystemTime(new Date('2026-10-19T18:00:00+09:00'));
  await open.click();
  const sheet = page.locator('dialog[open]');
  await sheet.locator('.second-list').waitFor();
  const nextRow = sheet.locator('.second-next');
  check(await nextRow.count() === 1, '상체 · 하체인데 다음 운동 미리 하기가 없습니다');
  const nextText = (await nextRow.textContent()).replace(/\s+/g, ' ');
  check(/다음 운동 미리 하기/.test(nextText) && /하체 ① · \d+개 · 약 \d+분/.test(nextText), '다음 운동 줄: ' + nextText);
  check(await sheet.locator('.second-why').count() === 0, '겹치지 않는데 까닭 줄이 있습니다');
  for (const cls of ['.second-circuit', '.second-cardio', '.second-more']) check(await sheet.locator(cls).count() === 1, '시트에 없습니다: ' + cls);
  check((await sheet.locator('.second-first').textContent()).includes('아침 · 상체 ①'), '시트에 앞 운동 줄이 없습니다');
  await both(page, shot, '2-sheet-split');

  await nextRow.click();
  await page.locator('.second-kicker').waitFor();
  check((await page.locator('.second-kicker').textContent()).trim() === '오늘 두 번째 운동', '두 번째 운동 표시가 없습니다');
  check((await page.locator('.today-day').textContent()).includes('하체 ①'), '두 번째 운동이 하체 ①이 아닙니다: ' + await page.locator('.today-day').textContent());
  check(await page.locator('.second-back').count() === 1, '아무것도 안 했는데 돌아가기가 없습니다');
  check(await page.locator('.five-min, .circuit-swap-link').count() === 0, '두 번째 운동에 5분만 하기 · 서킷으로 하기가 있습니다');
  await both(page, shot, '3-part2-list');

  // 두 번째 운동 — 한 세트 하고 다시 켠다(그대로여야 한다)
  await startWorkout(page);
  await doneSet(page);
  await skipRest(page);
  await page.waitForTimeout(150);
  await both(page, shot, '4-part2-workout');
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"], #focus:not([hidden])');
  const kept = await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const day = saved.sessions.filter((item) => item.date === '2026-10-19')[0];
    return {
      first: saved.settings.dayParts && saved.settings.dayParts.first.sets.length,
      now: saved.settings.todaySets.length,
      parts: day && day.parts ? day.parts.map((part) => part.part + part.kind).join(',') : '',
      second: day ? day.sets.filter((set) => set.part === 2).length : 0,
      all: day ? day.sets.length : 0,
    };
  }, KEY);
  check(kept.first === 2 && kept.now === 1, '다시 켜니 두 번째 운동 상태가 바뀌었습니다: ' + JSON.stringify(kept));
  check(kept.parts === '1strength,2strength' && kept.second === 1 && kept.all === 3, '저장소 그날 기록: ' + JSON.stringify(kept));
  await stageMenu(page, '운동 끝내기');
  const summary = page.locator('dialog[open]');
  await summary.locator('.summary-hero').waitFor();
  check(/^1세트/.test((await summary.locator('.summary-hero-meta').textContent()).trim()), '두 번째 운동 요약이 두 번째 것만이 아닙니다: ' + await summary.locator('.summary-hero-meta').textContent());
  const dayLine = (await summary.locator('.summary-day').textContent()).trim();
  check(dayLine.includes('아침 · 상체 ①') && dayLine.includes('저녁 · 하체 ①') && dayLine.includes('모두 3세트'), '하루 한 줄: ' + dayLine);
  await summary.getByRole('button', { name: '오늘 마치기' }).click();
  await closeDialogs(page);
  await page.locator('.done-card').waitFor();

  // 세 번째는 없다(창을 열 수 없다) — 카드에 운동 더 하기 · 이어서 하기
  check(await page.locator('.second-open').count() === 0, '두 번 했는데 또 한 번 더가 뜹니다');
  check(await page.locator('.done-card .done-links .closed-link', { hasText: '운동 더 하기' }).count() === 1, '두 번째 뒤 운동 더 하기가 없습니다');
  const parts = (await page.locator('.done-card .done-parts').textContent()).trim();
  check(parts.includes('아침 · 상체 ①') && parts.includes('저녁 · 하체 ①'), '끝 카드 두 운동 줄: ' + parts);
  const next = (await page.locator('.done-card .done-next').textContent()).trim();
  check(next.includes('상체 ②'), '다음 운동이 그다음 날(상체 ②)이 아닙니다: ' + next);
  await shot('4b-part2-done-390');

  // 기록 탭 — 약속 +2, 그날 보기에 두 운동
  await tab(page, '기록');
  await page.locator('.streak-card .streak-count').waitFor();
  const promise = (await page.locator('.streak-card .streak-count').textContent()).trim();
  check(promise === '4번 중 2번', '한 주 약속이 2 오르지 않았습니다: ' + promise);
  const strip = await page.locator('.week-strip .day-name').allTextContents();
  check(strip.some((name) => name.includes('상체 ①') && name.includes('하체 ①')), '요일 칸 오늘에 두 운동이 없습니다: ' + strip.join(' | '));
  check((await page.locator('.week-strip .day.planned .day-name').first().textContent()).trim() === '상체 ②', '요일 칸 다음 날: ' + strip.join(' | '));
  const row = page.locator('.history-row.history-two').first();
  const rowParts = (await row.locator('.history-part').allTextContents()).map((text) => text.trim());
  check(rowParts[0] === '아침 · 상체 ①' && rowParts[1] === '저녁 · 하체 ①', '최근 운동 줄: ' + rowParts.join(' / '));
  await row.click();
  const view = page.locator('dialog[open]');
  await view.locator('.history-part-head').first().waitFor();
  const heads = (await view.locator('.history-part-head').allTextContents()).map((text) => text.trim());
  check(heads.length === 2 && /^아침 · 상체 ① \d+분$/.test(heads[0]) && /^저녁 · 하체 ① \d+분$/.test(heads[1]), '그날 보기 머리: ' + heads.join(' / '));
  check(await view.locator('.history-lift').count() >= 2, '그날 보기에 운동마다 세트가 없습니다');
  await both(page, shot, '5-record-day');
  await closeDialogs(page);

  // 다음 날 — 그다음 날(상체 ②)
  await page.clock.setSystemTime(new Date('2026-10-20T08:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  check((await page.locator('.today-day').textContent()).includes('상체 ②'), '다음 날이 상체 ②가 아닙니다: ' + await page.locator('.today-day').textContent());
  check(await page.locator('.second-kicker').count() === 0, '다음 날에 두 번째 운동 표시가 남았습니다');

  // 화요일 — 아침 상체 ②, 저녁 유산소만(기존 유산소 적기). 약속은 한 번만 더
  await strengthDay(page);
  await page.clock.setSystemTime(new Date('2026-10-20T13:00:00+09:00'));
  await page.locator('.done-card .second-open').click();
  await page.locator('dialog[open] .second-cardio').click();
  await page.locator('.cardio-row').first().waitFor();
  check((await page.locator('.second-kicker').textContent()).trim() === '오늘 두 번째 운동', '유산소에 두 번째 운동 표시가 없습니다');
  check(await page.locator('.cardio-part-done').isDisabled(), '아무것도 안 적었는데 마칠 수 있습니다');
  check(await page.locator('.plan-row, .simple-list').count() === 0, '유산소만인데 근력 종목 목록이 보입니다');
  await shot('4c-part2-cardio-390');
  await page.locator('.cardio-row').first().click();
  await page.locator('.sheet button.finish', { hasText: '기록하기' }).click();
  await page.locator('.cardio-done').first().waitFor();
  await page.locator('.cardio-part-done').click();
  await page.locator('.done-card').waitFor();
  check((await page.locator('.done-card .done-time').textContent()).includes('유산소 20분'), '유산소 끝 카드: ' + await page.locator('.done-card').innerText());
  check(await page.locator('.second-open').count() === 0, '두 번 했는데 또 한 번 더가 뜹니다');
  check(await promiseText(page) === '4번 중 3번', '유산소를 덧붙인 날을 두 번 셌습니다: ' + await promiseText(page));
  await tab(page, '기록');
  const cardioParts = (await page.locator('.history-row.history-two').first().locator('.history-part').allTextContents()).map((text) => text.trim());
  check(cardioParts[0] === '아침 · 상체 ②' && cardioParts[1] === '낮 · 유산소', '상체 · 유산소 줄: ' + cardioParts.join(' / '));

  /* ── 2) 전신(주 3회) — 미리 하기는 없고 서킷이 두 번째 운동으로 ───────── */
  await freshStorage(page, url);
  await page.clock.setSystemTime(new Date('2026-10-26T08:00:00+09:00')); // 월요일
  await page.goto(url);
  await onboard(page, { days: 3 });
  await strengthDay(page);
  await page.clock.setSystemTime(new Date('2026-10-26T19:00:00+09:00'));
  await page.locator('.done-card .second-open').click();
  await page.locator('dialog[open] .second-list').waitFor();
  // 겹쳐도 고를 수 있다 — 흐린 줄이 아니라 누르는 줄 + 겹친다는 한 줄
  const fullNext = page.locator('dialog[open] button.second-next');
  check(await fullNext.count() === 1, '전신인데 다음 운동 미리 하기를 고를 수 없습니다');
  check(await page.locator('dialog[open] .second-off').count() === 0, '전신인데 흐린 줄이 있습니다');
  const caution = (await fullNext.locator('.second-caution').textContent()).trim();
  check(caution === '오전에 한 부위와 겹칩니다 · 회복이 덜 돼 무게가 덜 나올 수 있습니다', '겹침 한 줄: ' + caution);
  check(/전신 ② · \d+개 · 약 \d+분/.test((await fullNext.textContent()).replace(/\s+/g, ' ')), '전신 다음 운동 줄: ' + await fullNext.textContent());
  // 다른 날 고르기 — 전신 ③(보충)
  check(await page.locator('dialog[open] .second-other').count() === 1, '전신인데 다른 날 고르기가 없습니다');
  await both(page, shot, '6-sheet-overlap');
  // 펼치면 전신 ③ — 가볍게 · 차례는 그대로, 겹친다는 한 줄
  await page.locator('dialog[open] .second-other-head').click();
  await page.locator('dialog[open] .second-extra-day').first().waitFor();
  const fullOther = (await page.locator('dialog[open] .second-extra-day').allTextContents()).map((line) => line.replace(/\s+/g, ' ').trim());
  check(fullOther.length === 1 && fullOther[0].startsWith('전신 ③') && fullOther[0].includes('겹칩니다'), '전신 다른 날: ' + fullOther.join(' / '));
  await both(page, shot, '6b-sheet-overlap-open');
  await page.locator('dialog[open] .second-circuit').click();
  await page.locator('.circuit-card').waitFor();
  check((await page.locator('.second-kicker').textContent()).trim() === '오늘 두 번째 운동', '두 번째 서킷 표시가 없습니다');
  // 길이 · 강도는 한 줄 — 펼쳐도 빡세게는 막혀 있다(하루 두 번째 서킷)
  check((await page.locator('.circuit-choices-now').textContent()).trim() === '30분 · 강도 기본', '두 번째 서킷 길이 · 강도 한 줄: ' + await page.locator('.circuit-choices-now').textContent());
  await page.locator('.circuit-choices-toggle').click();
  const length = (await page.locator('.circuit-length button[aria-pressed="true"]').textContent()).trim();
  check(length === '30분', '두 번째 서킷 길이가 30분이 아닙니다: ' + length);
  const hard = page.locator('.circuit-mode .segmented button').nth(1);
  check(await hard.isDisabled(), '근력 운동을 한 날인데 빡세게를 고를 수 있습니다');
  check((await page.locator('.circuit-mode-why').textContent()).includes('기본 강도'), '빡세게 막은 까닭이 없습니다');
  check(await page.locator('.circuit-card .second-rest').count() === 1, '쉬는 부위 줄이 없습니다');
  check(await page.locator('.second-back').count() === 1, '두 번째 서킷에 돌아가기가 없습니다');
  await both(page, shot, '7-part2-circuit');
  await shortCircuit(page);
  // 두 번째 서킷도 같은 끝 카드 — 두 운동을 한 줄로, 더 열지 않는다(하루 두 번까지)
  check((await page.locator('.done-card .done-parts').textContent()).startsWith('오늘 두 번 — '), '두 번째 서킷 끝 카드에 두 운동 줄이 없습니다');
  check(await page.locator('.second-strength, .second-back, .second-open').count() === 0, '두 번 했는데 또 고를 것이 있습니다');
  await both(page, shot, '7b-part2-circuit-done');
  await tab(page, '기록');
  await page.locator('.streak-card .streak-count').waitFor();
  check((await page.locator('.streak-card .streak-count').textContent()).trim() === '3번 중 1번', '서킷을 덧붙인 날을 두 번 셌습니다: ' + await page.locator('.streak-card .streak-count').textContent());
  const fullParts = (await page.locator('.history-row.history-two').first().locator('.history-part').allTextContents()).map((text) => text.trim());
  check(fullParts[0] === '아침 · 전신 ①' && fullParts[1] === '저녁 · 서킷', '전신 · 서킷 줄: ' + fullParts.join(' / '));

  /* ── 3) 서킷 먼저 → 오늘 근력 운동도 하기 ─────────────────── */
  await freshStorage(page, url);
  await page.clock.setSystemTime(new Date('2026-11-02T07:30:00+09:00')); // 월요일
  await page.goto(url);
  await onboard(page, { days: 4 });
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await shortCircuit(page);
  await page.clock.setSystemTime(new Date('2026-11-02T18:30:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  // 근력 날과 같은 끝 카드 — 서킷 한 줄 · 조용한 "오늘 한 번 더 운동하기". 카드에 운동 더 하기 · 이어서 하기는 없다
  await page.locator('.done-card .second-open').waitFor();
  check((await page.locator('.done-card .done-title').textContent()).trim() === '오늘 운동을 마쳤습니다.', '서킷 뒤 끝 카드 제목이 다릅니다');
  check(await page.locator('.done-card .circuit-done-line').count() === 1, '서킷 뒤 끝 카드에 서킷 한 줄이 없습니다');
  check(await page.locator('.done-card .closed-link', { hasText: '운동 더 하기' }).count() === 0, '서킷 뒤 끝 카드에 운동 더 하기가 있습니다');
  await both(page, shot, '8-circuit-done-card');
  await page.locator('.done-card .second-open').click();
  // 창의 근력 줄 이름은 "오늘 근력 운동도 하기" — 서킷 · 유산소 · 운동 더 하기 줄은 없다
  const strength = page.locator('dialog[open] .second-strength');
  await strength.waitFor();
  const strengthText = (await strength.textContent()).replace(/\s+/g, ' ');
  check(strengthText.includes('오늘 근력 운동도 하기') && /하체 ① · \d+개 · 약 \d+분/.test(strengthText), '서킷 뒤 근력 줄: ' + strengthText);
  check(await page.locator('dialog[open] .second-circuit, dialog[open] .second-cardio, dialog[open] .second-more').count() === 0, '서킷 뒤 창에 서킷 · 유산소 · 운동 더 하기 줄이 있습니다');
  // 서킷 먼저인 날도 다른 날 고르기(보충)가 있다
  check(await page.locator('dialog[open] .second-other').count() === 1, '서킷 뒤에 다른 날 고르기가 없습니다');
  check((await page.locator('dialog[open] .second-first').textContent()).includes('서킷'), '앞 운동 줄에 서킷이 없습니다: ' + await page.locator('dialog[open] .second-first').textContent());
  await both(page, shot, '8-circuit-then-strength');
  await strength.click();
  await page.locator('.second-kicker').waitFor();
  check((await page.locator('.today-day').textContent()).includes('하체 ①'), '서킷 뒤 근력이 하체 ①이 아닙니다');
  // 아무것도 안 했으면 돌아가기 — 서킷만 한 날 그대로
  await page.locator('.second-back').click();
  await page.locator('.done-card .second-open').waitFor();
  check(await page.locator('.done-card .circuit-done-line').count() === 1, '돌아갔더니 오늘 서킷이 사라졌습니다');
  const back = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.dayParts, KEY);
  check(!back, '돌아갔는데 두 번째 운동이 남았습니다');

  /* ── 4) 상체 또 하기 — 다른 날 고르기(보충 운동) ─────────────── */
  await freshStorage(page, url);
  await page.clock.setSystemTime(new Date('2026-11-09T08:00:00+09:00')); // 월요일 아침
  await page.goto(url);
  await onboard(page, { days: 4 });
  check((await page.locator('.today-day').textContent()).includes('상체 ①'), '4) 첫날이 상체 ①이 아닙니다');
  await strengthDay(page);
  const promiseBefore = await promiseText(page);
  check(promiseBefore === '4번 중 1번', '4) 아침 뒤 약속: ' + promiseBefore);
  await page.clock.setSystemTime(new Date('2026-11-09T19:00:00+09:00'));
  await page.locator('.done-card .second-open').click();
  const sheet4 = page.locator('dialog[open]');
  await sheet4.locator('.second-list').waitFor();
  const other = sheet4.locator('.second-other');
  check(await other.count() === 1, '다른 날 고르기가 없습니다');
  check(/^다른 날 고르기\s*가볍게 · 차례는 그대로/.test((await other.locator('.second-other-head').textContent()).trim()), '다른 날 고르기 줄: ' + await other.locator('.second-other-head').textContent());
  await other.locator('.second-other-head').click();
  const dayRows = other.locator('.second-extra-day');
  await dayRows.first().waitFor();
  // 이름 · 한 줄 · 겹침 줄을 띄어서 읽는다
  const dayTexts = await dayRows.evaluateAll((nodes) => nodes.map((node) => [...node.querySelectorAll('.plan-main > span')].map((span) => span.textContent.trim()).join(' ')));
  check(dayTexts.length === 2, '다른 날이 둘(상체 ② · 하체 ②)이 아닙니다: ' + dayTexts.join(' / '));
  const upper2 = dayTexts.findIndex((line) => line.startsWith('상체 ②'));
  const lower2 = dayTexts.findIndex((line) => line.startsWith('하체 ②'));
  check(upper2 >= 0 && lower2 >= 0, '다른 날 줄: ' + dayTexts.join(' / '));
  // "가볍게 · 차례는 그대로"는 머리 줄에 한 번 — 날마다 또 붙이지 않는다
  check(/상체 ② · [1-4]개 · 약 \d+분/.test(dayTexts[upper2]) && !dayTexts.some((line) => line.includes('차례는 그대로')), '상체 ② 줄: ' + dayTexts[upper2]);
  check(dayTexts[upper2].includes('오전에 한 부위와 겹칩니다 · 회복이 덜 돼 무게가 덜 나올 수 있습니다'), '상체 ②에 겹친다는 한 줄이 없습니다: ' + dayTexts[upper2]);
  check(!dayTexts[lower2].includes('겹칩니다'), '하체 ②에 겹친다는 한 줄이 있습니다: ' + dayTexts[lower2]);
  await page.evaluate(() => document.querySelector('dialog[open] .second-other').scrollIntoView({ block: 'center' }));
  await both(page, shot, '9-sheet-other-days');
  await dayRows.nth(upper2).click();
  await page.locator('.second-kicker').waitFor();
  check((await page.locator('.second-kicker').textContent()).includes('보충'), '보충 운동 표시가 없습니다: ' + await page.locator('.second-kicker').textContent());
  check((await page.locator('.today-day').textContent()).includes('상체 ②'), '보충 운동이 상체 ②가 아닙니다: ' + await page.locator('.today-day').textContent());
  const liftCount = Number(((await page.locator('.today-sub').first().textContent()).match(/(\d+)개/) || [])[1]);
  check(liftCount >= 1 && liftCount <= 4, '보충 운동 종목 수: ' + liftCount);
  const setLines = (await page.locator('.plan-sets').allTextContents()).map((line) => line.trim()).filter(Boolean);
  check(setLines.every((line) => /^2세트/.test(line)), '보충 운동 세트가 2세트가 아닙니다: ' + setLines.join(' / '));
  await both(page, shot, '10-extra-part');
  await startWorkout(page);
  await doneSet(page);
  await skipRest(page);
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();
  await closeDialogs(page);
  await page.locator('.done-card').waitFor();
  const parts4 = (await page.locator('.done-card .done-parts').textContent()).trim();
  check(parts4.includes('아침 · 상체 ①') && parts4.includes('저녁 · 상체 ② 보충'), '끝 카드 두 운동 줄: ' + parts4);
  const next4 = (await page.locator('.done-card .done-next').textContent()).trim();
  check(next4.includes('하체 ①'), '보충 뒤 다음 운동이 그대로 하체 ①이 아닙니다: ' + next4);
  const stored4 = await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const day = saved.sessions.filter((item) => item.date === '2026-11-09')[0];
    return day && day.parts ? day.parts.map((part) => part.part + part.kind + (part.extra ? '+extra' : '')).join(',') : '';
  }, KEY);
  check(stored4 === '1strength,2strength+extra', '저장소 그날 parts: ' + stored4);
  check(await promiseText(page) === '4번 중 1번', '보충 운동이 약속에 들어갔습니다: ' + await promiseText(page));
  await tab(page, '기록');
  const row4 = page.locator('.history-row.history-two').first();
  const rowParts4 = (await row4.locator('.history-part').allTextContents()).map((text) => text.trim());
  check(rowParts4[0] === '아침 · 상체 ①' && rowParts4[1] === '저녁 · 상체 ② 보충', '최근 운동 줄: ' + rowParts4.join(' / '));
  const strip4 = await page.locator('.week-strip .day-name').allTextContents();
  check((await page.locator('.week-strip .day.planned .day-name').first().textContent()).trim() === '하체 ①', '요일 칸 다음 날: ' + strip4.join(' | '));
  await page.evaluate(() => document.querySelector('.history-row.history-two').scrollIntoView({ block: 'center' }));
  await both(page, shot, '11-record-extra');
  // 다음 날 — 그대로 하체 ①
  await page.clock.setSystemTime(new Date('2026-11-10T08:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  check((await page.locator('.today-day').textContent()).includes('하체 ①'), '보충 다음 날이 하체 ①이 아닙니다: ' + await page.locator('.today-day').textContent());
}

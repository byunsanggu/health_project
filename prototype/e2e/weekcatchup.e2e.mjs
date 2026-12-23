// 이번 주가 밀렸을 때 · 쉬는 날 한 줄 · 격주 종목이 늘지 않을 때.
//   금요일, 주 4회 중 월요일 하나만 했다 → 오늘 화면에 조용한 카드 하나("이번 주 남은 3일에 2번만 해도 됩니다 · 하체 ① · 상체 ②")
//   → "이렇게 하기" 한 번이면 이번 주 남은 차례가 그 날들로(오늘 · 내일 · 이번 주 칸), 이번 주 약속은 한 만큼 + 고른 날(3번)로
//   맞춘다("이번 주는 3번으로 맞췄습니다" 한 번). 연속 카드도 "3번 중 1번" — 그 주에만, 4주에 한 번만(그 안의 밀린 주는 알리기만).
//   격주로 하는 보조 종목이 3번 연속 그대로면 오늘 › 자세히에 "3번 연속" 처방.
//   고른 날을 다 한 일요일 · 계획상 쉬는 수요일에는 "쉬는 날 · 10분 걷기 · 스트레칭" — 누르면 유산소 기록 · 따라 하는 스트레칭이고,
//   운동한 날로 세지 않는다(약속 칸 숫자 그대로).
import { check, onboard, tab, todayDetail } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const DAY = 24 * 3600 * 1000;

async function nextDay(page, days = 1) {
  await page.clock.fastForward(days * DAY);
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
}

/** 저장소에 운동 기록을 더한다 — rows: [{ date, template(번호) | slots, weight, reps? }] */
async function addSessions(page, rows) {
  await page.evaluate(({ key, rows }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const templates = saved.program.templates;
    saved.sessions = (saved.sessions || []).concat(rows.map((row, i) => {
      const slots = row.template != null ? templates[row.template].slots : row.slots;
      return {
        id: 'seed-' + row.date + '-' + i + '-' + Math.random().toString(36).slice(2, 6), date: row.date, updatedAt: row.date + 'T10:00:00Z',
        sets: slots.filter((slot) => !(row.skip || []).includes(slot.exerciseId)).flatMap((slot) => Array.from({ length: slot.sets || 3 }, () => ({
          // 횟수는 그 자리 범위 가운데 — 범위를 벗어나면 반복 수 바꾸기 제안이 먼저 뜬다
          exerciseId: slot.exerciseId, weightKg: row.weight, rir: 2,
          reps: row.reps || (slot.repRange ? Math.round((slot.repRange.min + slot.repRange.max) / 2) : 10),
        }))),
      };
    }));
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, rows });
}

async function streakCount(page) {
  await tab(page, '기록');
  const text = (await page.locator('.streak-count').first().textContent()).trim();
  await tab(page, '오늘');
  return text;
}

async function noOverflow(page, what) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, `360px에서 가로로 넘칩니다 — ${what}`);
}

async function shotBoth(page, shot, locator, name) {
  await locator.scrollIntoViewIfNeeded();
  await shot(name + '-390');
  await page.setViewportSize({ width: 360, height: 640 });
  await locator.scrollIntoViewIfNeeded();
  await noOverflow(page, name);
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
}

export default async function ({ page, url, shot }) {
  // 금요일 저녁 — 주 4회(월 · 화 · 목 · 금)
  await page.clock.install({ time: new Date('2026-12-04T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });

  // 지난 4주는 네 번씩 다 했고(무게는 주마다 오른다), 이번 주는 월요일 상체 ①만
  const weeks = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'];
  const rows = [];
  weeks.forEach((monday, w) => [0, 1, 3, 4].forEach((offset, t) => {
    rows.push({ date: new Date(Date.parse(monday + 'T00:00:00Z') + offset * DAY).toISOString().slice(0, 10), template: t, weight: 20 + w * 2.5 });
  }));
  rows.push({ date: '2026-11-30', template: 0, weight: 30 });
  await addSessions(page, rows);
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');

  // 1) 오늘 — 밀린 주 카드 하나
  const card = page.locator('.catchup-card');
  check(await card.count() === 1, '밀린 주 카드가 없습니다');
  const title = (await card.locator('.catchup-title').textContent()).trim();
  check(title === '이번 주 남은 3일에 2번만 해도 됩니다', '카드 제목: ' + title);
  const names = (await card.locator('.catchup-days').textContent()).trim().split(' · ');
  check(names.length === 2 && names.every((name) => /^(상체|하체) [①②]$/.test(name)), '고른 날: ' + names.join(' · '));
  // 덜 한 부위부터 — 이번 주에 하체를 안 했으니 하체 날이 든다
  check(names.some((name) => name.startsWith('하체')), '하체를 안 한 주인데 하체 날을 고르지 않았습니다: ' + names.join(' · '));
  check((await card.textContent()).includes('이번 주 약속을 3번으로 맞춥니다'), '약속이 어떻게 되는지 말하지 않습니다: ' + await card.textContent());
  check(!/디로드|볼륨|RIR/.test(await card.textContent()), '어려운 말이 있습니다');
  check(await page.locator('.rest-line').count() === 0, '밀린 주에 쉬는 날 줄이 같이 뜹니다');
  const before = await streakCount(page);
  check(before === '4번 중 1번', '약속 칸: ' + before);
  await shotBoth(page, shot, card, '1-catchup');

  // 2) 이렇게 하기 — 오늘이 고른 첫 날, 카드는 사라지고 저장된다. 이번 주 약속은 3번(한 만큼 1 + 고른 날 2)으로, 한 번 조용히 알린다
  await card.locator('.catchup-yes').click();
  check(await page.locator('.catchup-card').count() === 0, '적용했는데 카드가 그대로입니다');
  check((await page.locator('#pt-toast').textContent()).trim() === '이번 주는 3번으로 맞췄습니다', '맞췄다는 한 줄: ' + await page.locator('#pt-toast').textContent().catch(() => '없음'));
  await shot('1a-catchup-accepted-390');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot('1a-catchup-accepted-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 360, height: 640 });
  await noOverflow(page, '맞춘 뒤');
  await shot('1a-catchup-accepted-360');
  await page.setViewportSize({ width: 390, height: 844 });
  const targets = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.weekTargets, KEY);
  check(targets && targets['2026-11-30'] === 3, '이번 주 약속이 저장되지 않았습니다: ' + JSON.stringify(targets));
  check((await page.locator('.today-day').textContent()).trim() === '오늘은 ' + names[0], '오늘 할 날: ' + await page.locator('.today-day').textContent());
  const plan = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.weekPlan, KEY);
  check(plan && plan.monday === '2026-11-30' && plan.from === 1 && plan.days.length === 2, '이번 주 계획이 저장되지 않았습니다: ' + JSON.stringify(plan));
  check(await streakCount(page) === '3번 중 1번', '연속 카드가 맞춘 약속(3번)을 말하지 않습니다: ' + await streakCount(page));
  // 이번 주 칸 — 오늘(금) 첫 날, 토 둘째 날, 일 쉬는 날
  await tab(page, '기록');
  const cells = await page.locator('.week-strip .day').evaluateAll((nodes) => nodes.map((node) => node.className + '|' + node.querySelector('.day-name').textContent));
  check(/today/.test(cells[4]) && cells[4].endsWith('|' + names[0]), '금요일 칸: ' + cells[4]);
  check(/planned/.test(cells[5]) && cells[5].endsWith('|' + names[1]), '토요일 칸: ' + cells[5]);
  check(/rest/.test(cells[6]), '일요일 칸: ' + cells[6]);
  const msg = (await page.locator('.streak-msg').first().textContent()).trim();
  check(msg.includes('마무리합니다') && !msg.includes('한 만큼 셉니다'), '연속 카드 한 줄: ' + msg);
  await page.locator('.streak-card').first().scrollIntoViewIfNeeded();
  await shot('1b-week');
  await tab(page, '오늘');

  // 3) 격주 보조 종목 — 2주마다 같은 무게 · 같은 횟수로 네 번(마지막으로 늘어난 뒤 3번 연속 그대로)이면 오늘 › 자세히에 처방
  const accessory = await page.evaluate(({ key, day }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const E = window.FitEngine;
    const slots = saved.program.templates[saved.settings.weekPlan.days[0]].slots;
    const pick = slots.find((slot) => slot.role !== 'primary' && slot.repRange && (() => {
      const exercise = E.EXERCISES.find((item) => item.id === slot.exerciseId);
      return exercise && !E.isUnloaded(exercise) && !E.isTimed(exercise) && !E.isAssisted(exercise);
    })());
    return pick ? {
      id: pick.exerciseId, name: E.EXERCISES.find((item) => item.id === pick.exerciseId).name, day,
      repRange: pick.repRange, reps: Math.round((pick.repRange.min + pick.repRange.max) / 2),
    } : null;
  }, { key: KEY, day: names[0] });
  check(accessory, '오늘 할 날에 무게를 싣는 보조 종목이 없습니다');
  // 그 종목은 지난 기록에서 빼고(주마다 오르던 것), 격주 토요일에만 12kg × 범위 가운데 횟수로 네 번
  await page.evaluate(({ key, id }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.sessions = saved.sessions.map((session) => Object.assign({}, session, { sets: session.sets.filter((set) => set.exerciseId !== id) }));
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, id: accessory.id });
  await addSessions(page, ['2026-10-10', '2026-10-24', '2026-11-07', '2026-11-21'].map((date) => ({
    date, slots: [{ exerciseId: accessory.id, sets: 3, repRange: accessory.repRange }], weight: 12,
  })));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await todayDetail(page);
  const tip = page.locator(`.plateau-card[data-exercise="${accessory.id}"]`);
  check(await tip.count() === 1, '격주 보조 종목의 늘지 않는 카드가 없습니다: ' + accessory.name);
  const head = (await tip.locator('.plateau-head').textContent()).trim();
  check(head === `${accessory.name} — 3번 연속 12kg × ${accessory.reps}회에서 늘지 않았습니다.`, '카드: ' + head);
  check(!/주째/.test(await tip.textContent()), '"N주째"가 남았습니다');
  await shotBoth(page, shot, tip, '2-plateau');
  await page.locator('.today-more').click();

  // 4) 금요일에 첫 날을 했다 → 토요일은 고른 둘째 날. 카드는 다시 뜨지 않는다
  await addSessions(page, [{ date: '2026-12-04', template: plan.days[0], weight: 32.5 }]);
  await nextDay(page);
  check((await page.locator('.today-day').textContent()).trim() === '오늘은 ' + names[1], '토요일에 할 날: ' + await page.locator('.today-day').textContent());
  check(await page.locator('.catchup-card').count() === 0, '정한 주에 카드가 또 뜹니다');

  // 5) 일요일 — 토요일에 둘째 날도 했다 → 맞춘 약속(3번)을 다 했으니 쉬는 날(목록은 그대로 둔다). 연속 카드도 지킨 주
  await addSessions(page, [{ date: '2026-12-05', template: plan.days[1], weight: 32.5 }]);
  await nextDay(page);
  const rest = page.locator('.rest-line');
  check(await rest.count() === 1, '고른 날을 다 한 일요일에 쉬는 날 줄이 없습니다');
  check((await rest.textContent()).replace(/\s+/g, ' ').trim() === '10분 걷기스트레칭', '쉬는 날 줄: ' + await rest.textContent());
  check((await page.locator('.today-title').textContent()).trim() === '오늘은 쉬는 날입니다', '고른 날을 다 한 날 제목: ' + await page.locator('.today-title').textContent());
  check((await page.locator('.today-sub').textContent()).startsWith('이번 주 3번을 다 했습니다'), '쉬는 날 한 줄이 맞춘 약속을 말하지 않습니다: ' + await page.locator('.today-sub').textContent());
  check(await page.locator('.start-cta').count() === 1, '쉬는 날이어도 운동은 할 수 있어야 합니다');
  // 쉬는 날의 운동 시작은 테두리 버튼(채운 버튼이 아니다)
  check(await page.locator('.start-cta.start-soft').count() === 1, '쉬는 날인데 운동 시작이 채운 버튼입니다');
  const sunday = await streakCount(page);
  check(sunday === '3번 중 3번', '일요일 약속 칸: ' + sunday);
  await tab(page, '기록');
  check((await page.locator('.streak-msg').first().textContent()).includes('약속을 지켰습니다'), '맞춘 약속을 다 했는데 지켰다고 하지 않습니다: ' + await page.locator('.streak-msg').first().textContent());
  await tab(page, '오늘');
  await shotBoth(page, shot, rest, '3-rest-sunday');

  // 10분 걷기 → 오늘 › 자세히의 유산소 기록(빠르게 걷기 10분이 골라져 있다) → 기록하기 — 운동한 날로 세지 않는다
  await rest.locator('.rest-walk').click();
  const cardio = page.locator('#cardio-sheet');
  check(await cardio.count() === 1, '유산소 기록이 열리지 않았습니다');
  check((await cardio.locator('.cardio-head b').textContent()).includes('걷기'), '걷기가 골라져 있지 않습니다');
  check((await cardio.locator('.cardio-minutes input').inputValue()) === '10', '10분이 골라져 있지 않습니다');
  await shot('3b-walk');
  await cardio.locator('button.finish', { hasText: '기록하기' }).click();
  check(await streakCount(page) === '3번 중 3번', '걷기를 운동한 날로 셌습니다');
  if ((await page.locator('.today-more').getAttribute('aria-expanded')) === 'true') await page.locator('.today-more').click();
  check((await page.locator('.rest-line .rest-walk').textContent()).includes('✓'), '걷기를 했는데 표시가 없습니다');

  // 스트레칭 → 따라 하는 스트레칭 화면("스트레칭" · 최근에 쓴 부위) → 끝 — 역시 세지 않는다
  await page.locator('.rest-line .rest-stretch').click();
  check((await page.locator('.session-head h2').first().textContent()).trim() === '스트레칭', '스트레칭 화면이 아닙니다');
  check(await page.locator('.warm-stage .warm-step').count() >= 3, '스트레칭 동작이 모자랍니다');
  await shot('4-stretch');
  await page.locator('.cool-done').click();
  check((await page.locator('.rest-line .rest-stretch').textContent()).includes('✓'), '스트레칭을 했는데 표시가 없습니다');
  check(await streakCount(page) === '3번 중 3번', '스트레칭을 운동한 날로 셌습니다');

  // 6) 다음 주 수요일 — 월 · 화를 제때 했으면 오늘은 계획상 쉬는 날: 한 줄만(목록 · 운동 시작은 그대로). 약속은 평소(4번)로 돌아온다
  await addSessions(page, [{ date: '2026-12-07', template: 0, weight: 35 }, { date: '2026-12-08', template: 1, weight: 35 }]);
  await nextDay(page, 3);
  check(await page.locator('.catchup-card').count() === 0, '제때 하는 주에 밀린 주 카드가 뜹니다');
  check(await streakCount(page) === '4번 중 2번', '다음 주 약속이 평소로 돌아오지 않았습니다: ' + await streakCount(page));
  const wed = page.locator('.rest-line');
  check(await wed.count() === 1, '계획상 쉬는 수요일에 걷기 · 스트레칭 줄이 없습니다');
  check((await page.locator('.today-title').textContent()).trim() === '오늘은 쉬는 요일입니다', '쉬는 요일 제목: ' + await page.locator('.today-title').textContent());
  check((await page.locator('.rest-day-next').textContent()).startsWith('하고 싶으면 '), '쉬는 요일에도 오늘 할 수 있는 운동은 보여야 합니다');
  // 누르면 오늘 할 날 고르기 — 고른 날로 오늘 목록이 바뀐다
  await page.locator('.rest-day-next').click();
  await page.locator('dialog[open] .day-row').first().waitFor();
  const dayRows = page.locator('dialog[open] .day-row');
  check(await dayRows.count() >= 2, '쉬는 요일에서 고를 날이 없습니다');
  const pickedBefore = (await page.locator('.rest-day-next .today-plan-now').textContent()).trim();
  const other = page.locator('dialog[open] .day-row[aria-pressed="false"]').first();
  const otherName = (await other.locator('.name > span').first().textContent()).trim();
  await other.click();
  if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  const pickedAfter = (await page.locator('.rest-day-next .today-plan-now').textContent()).trim();
  check(pickedAfter !== pickedBefore && pickedAfter.includes(otherName), '고른 날로 바뀌지 않았습니다: ' + JSON.stringify({ pickedBefore, otherName, pickedAfter }));
  check(await page.locator('.start-cta').count() === 1, '쉬는 요일에도 운동 시작은 그대로여야 합니다');
  await shotBoth(page, shot, wed, '5-rest-wednesday');

  // 오늘 이미 운동했으면(세트가 있다) 쉬는 날 줄은 없다
  await addSessions(page, [{ date: '2026-12-09', template: 2, weight: 35 }]);
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  check(await page.locator('.rest-line').count() === 0, '오늘 운동했는데 쉬는 날 줄이 뜹니다');

  // 목요일(운동하러 가는 요일)에는 없다
  await nextDay(page);
  check(await page.locator('.rest-line').count() === 0, '운동하는 요일에 쉬는 날 줄이 뜹니다');

  // 7) 그다음 주 일요일 — 월요일 하나만 했다(밀린 주). 4주 안에 이미 약속을 맞춘 적이 있으니 이번에는 알리기만 —
  //    "N번만 해도 됩니다"라고 하지 않고, 받아들여도 약속은 4번 그대로
  await addSessions(page, [{ date: '2026-12-14', template: 0, weight: 37.5 }]);
  await page.clock.setSystemTime(new Date('2026-12-20T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  const limited = page.locator('.catchup-card');
  check(await limited.count() === 1, '밀린 주인데 카드가 없습니다');
  check(/할 수 있습니다$/.test((await limited.locator('.catchup-title').textContent()).trim()), '4주 안인데 "만 해도 됩니다"라고 합니다: ' + await limited.locator('.catchup-title').textContent());
  check((await limited.textContent()).includes('4주에 한 번'), '왜 약속을 안 줄이는지 말하지 않습니다');
  check((await limited.locator('.catchup-yes').textContent()).trim() === '이 순서로 하기', '알리기만 하는 카드의 버튼: ' + await limited.locator('.catchup-yes').textContent());
  await shotBoth(page, shot, limited, '6-catchup-limited');
  await limited.locator('.catchup-yes').click();
  check(await streakCount(page) === '4번 중 1번', '4주 안에 약속을 또 줄였습니다: ' + await streakCount(page));
  const after = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.weekTargets, KEY);
  check(after && !after['2026-12-14'], '4주 안인데 그 주 약속이 저장됐습니다: ' + JSON.stringify(after));
}

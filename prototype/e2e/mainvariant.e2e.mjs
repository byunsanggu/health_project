// 메인 종목도 지루하지 않게 — 두 과정마다 비슷한 종목(짝)으로 바꿨다가 다시 돌아온다. 중급 · 주 4회 · 대형 헬스장.
//   2번째 과정의 가볍게 하는 주: 오늘 한 줄이 "다음 주부터 … 메인도 바꿉니다 · 바벨 벤치프레스 → 인클라인 바벨프레스 등"
//   3번째 과정 시작: 새 과정 카드에 "메인 종목도 바꿉니다", 오늘 첫 운동이 인클라인 바벨프레스(벤치 기록으로 낮게 잡은 무게),
//   내 정보 › 프로그램 규칙 문장에 "두 과정마다 비슷한 종목으로". 5번째 과정 시작: 처음 종목(바벨 벤치프레스)으로 돌아온다.
import { check, gymTab, onboard, settleHistory, tab } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
// 화요일 — 처음 설정한 과정은 그 주 월요일(11월 30일)부터. 중급은 5주 쌓고 한 주 가볍게
const DELOAD_DAY = '2026-12-01T18:00:00+09:00';
const NEXT_WEEK = '2026-12-08T18:00:00+09:00';

/** 지난 과정 동안 한 운동 — 메인마다 같은 무게(벤치 80kg × 8회 …). 과정을 이어 세려면 2주 안에 한 날이 있어야 한다. */
const LIFTS = [
  ['barbell-bench-press', 80, 8], ['lat-pulldown', 65, 10], ['back-squat', 100, 6], ['one-arm-dumbbell-row', 32, 10],
  ['dumbbell-bench-press', 30, 10], ['conventional-deadlift', 140, 5],
];

async function setBlock(page, block, sessionDates) {
  // 창을 닫은 뒤의 뒤로 이동(history.back → 다시 그리기 · 저장)이 끝난 뒤에 적는다 — 그 저장이 넣은 과정을 덮어썼다
  await settleHistory(page);
  await page.evaluate(({ key, value, dates, lifts }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.settings.block = value;
    saved.settings.blockNews = null;
    const have = new Set((saved.sessions || []).map((item) => item.date));
    saved.sessions = (saved.sessions || []).concat(dates.filter((day) => !have.has(day)).map((day) => ({
      id: 'mv-' + day, date: day, updatedAt: day + 'T10:00:00Z',
      sets: lifts.flatMap(([id, kg, reps]) => [1, 2, 3].map(() => ({ exerciseId: id, weightKg: kg, reps, rir: 2 }))),
    })));
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, value: block, dates: sessionDates, lifts: LIFTS });
}

async function reloadToday(page) {
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
}

const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);

async function at360(page) {
  await page.setViewportSize({ width: 360, height: 640 });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), '360px에서 가로로 넘칩니다');
}
async function at390(page) { await page.setViewportSize({ width: 390, height: 844 }); }

/** 두 크기로 — 찍을 것을 화면 위쪽에 두고 */
async function shotBoth(page, shot, name, locator) {
  for (const [size, set] of [['390', at390], ['360', at360]]) {
    await set(page);
    if (locator) await locator.evaluate((node) => node.scrollIntoView({ block: 'start' }));
    else await page.evaluate(() => window.scrollTo(0, 0));
    await shot(name + '-' + size);
  }
  await at390(page);
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(DELOAD_DAY) });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });

  // 헬스장 유형을 "대형 · 프랜차이즈"로 — 트랩바 · 인클라인 벤치 · 체스트 서포티드 로우까지 있다
  await gymTab(page);
  await page.locator('.gym-here').getByRole('button', { name: '기구 고치기' }).click();
  await page.locator('dialog .chip-row .pick', { hasText: '대형 · 프랜차이즈' }).click();
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const first = await saved(page);
  check(first.answers.gym.equipmentIds.includes('trap-bar'), '대형 헬스장 기구가 아닙니다');
  const mains = first.program.templates.map((template) => template.slots.filter((slot) => slot.role === 'primary').map((slot) => slot.exerciseId));
  check(mains[0][0] === 'barbell-bench-press' && mains[1][0] === 'back-squat' && mains[3][0] === 'conventional-deadlift',
    '처음 메인이 예상과 다릅니다: ' + JSON.stringify(mains));
  check(!first.program.mainHomes, '처음부터 짝으로 하는 메인이 있습니다');

  // 1) 2번째 과정의 가볍게 하는 주(6주째) — 다음 주 3번째 과정에 메인이 바뀐다고 한 번, 짧게
  const weekly = ['2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24', '2026-11-27'];
  await setBlock(page, {
    number: 2, startedOn: '2026-10-26', level: 'intermediate', transition: null, technicalIntroduced: null,
    deloadOn: null, firstStartedOn: '2026-09-14', monthsAtStart: 14,
  }, weekly);
  await reloadToday(page);
  // 가볍게 하는 주에는 오늘 목록 밑의 "다음 주 …" 한 줄을 붙이지 않는다(쉬는 주다) — 메인이 바뀐다는 말은 아래 기록 › 자세히의
  // 내 프로그램 "다음" 줄과 다음 주 새 과정 카드가 한다
  check(await page.locator('.variety-line').count() === 0, '가볍게 하는 주인데 오늘 목록 밑에 다음 주 한 줄이 있습니다: ' + await page.locator('.variety-line').first().textContent().catch(() => ''));
  await shot('1-deload-today-390');
  // 아직은 바뀌지 않았다 — 과정 한가운데서 바꾸지 않는다
  check((await saved(page)).program.templates[0].slots[0].exerciseId === 'barbell-bench-press', '가볍게 하는 주에 메인이 바뀌었습니다');
  // 기록 › 자세히의 내 프로그램 "다음" 줄도 같은 이야기
  await tab(page, '기록');
  const more = page.locator('.record-more');
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  const next = (await page.locator('.sheet.roadmap .roadmap-next').textContent()).trim();
  check(/먼저 하는 큰 운동도 비슷한 종목으로 바꿉니다\(바벨 벤치프레스 → 인클라인 바벨프레스 등\)/.test(next), '내 프로그램 다음 줄: ' + next);
  await tab(page, '오늘');

  // 2) 다음 주 — 3번째 과정. 새 과정 카드에 메인 이야기, 오늘 첫 운동은 인클라인 바벨프레스
  await setBlock(page, {
    number: 2, startedOn: '2026-10-26', level: 'intermediate', transition: null, technicalIntroduced: null,
    deloadOn: null, firstStartedOn: '2026-09-14', monthsAtStart: 14,
  }, ['2026-12-01']);
  await page.clock.setSystemTime(new Date(NEXT_WEEK));
  await reloadToday(page);
  const after = await saved(page);
  check(after.settings.block.number === 3, '3번째 과정으로 넘어가지 않았습니다: ' + JSON.stringify(after.settings.block));
  check(after.program.mainHomes && after.program.mainHomes['incline-barbell-press'] === 'barbell-bench-press',
    '짝으로 하는 메인 기록이 없습니다: ' + JSON.stringify(after.program.mainHomes));
  const card = page.locator('.block-news');
  check(await card.count() === 1, '새 과정 카드가 없습니다');
  const label = card.locator('.news-main-label');
  check((await label.first().textContent()).trim() === '먼저 하는 큰 운동도 바꿉니다', '메인 줄 제목: ' + await label.first().textContent());
  const rows = await card.locator('.news-main').allTextContents();
  check(rows.some((row) => row.replace(/\s+/g, ' ').includes('바벨 벤치프레스→인클라인 바벨프레스') ||
    row.replace(/\s+/g, '').includes('바벨벤치프레스→인클라인바벨프레스')), '벤치 → 인클라인 줄이 없습니다: ' + rows.join(' / '));
  check(rows.length >= 4, '바뀐 메인이 너무 적습니다: ' + rows.join(' / '));
  check(/두 과정 뒤 다시 돌아옵니다/.test(await card.locator('.news-main-note').textContent()), '돌아온다는 말이 없습니다');
  const listLabels = await card.locator('.list-label').allTextContents();
  check(!listLabels.some((text) => /큰 운동은 그대로/.test(text)), '메인이 바뀌는데 "메인은 그대로"라고 합니다: ' + listLabels.join(' / '));
  // 보조 종목 목록은 접혀 있다 — "바뀐 보조 종목 N개 보기 ›" 하나, 누르면 그 자리에서 펼친다
  const toggle = card.locator('.news-accessory-toggle');
  check(await toggle.count() === 1 && /^바뀐 보조 종목 \d+개 보기 ›$/.test((await toggle.textContent()).trim()), '보조 종목 접기 줄: ' + await toggle.textContent().catch(() => '없음'));
  check(await card.locator('.news-accessory-list').count() === 0, '보조 종목 목록이 처음부터 펼쳐져 있습니다');
  await shotBoth(page, shot, '2-news', card);
  await page.emulateMedia({ colorScheme: 'dark' });
  await card.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await shot('2-news-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await toggle.click();
  await page.locator('.block-news .news-accessory-list').waitFor();
  // "바뀐 보조 종목"에는 메인이 없다
  const accessoryRows = (await card.locator('.news-accessory-list .news-change').allTextContents()).join(' / ');
  check(accessoryRows.length > 0, '펼쳤는데 보조 종목 줄이 없습니다');
  check(!/인클라인 바벨프레스|트랩바 데드리프트|프론트 스쿼트/.test(accessoryRows), '보조 종목 줄에 메인: ' + accessoryRows);
  check((await card.locator('.news-accessory-toggle').textContent()).trim() === '바뀐 보조 종목 접기 ‹', '펼친 뒤 접기 줄이 없습니다');
  await shotBoth(page, shot, '2b-news-open', card);

  // 오늘(상체 A) 첫 운동 — 인클라인 바벨프레스, 벤치 80kg × 8회 기록으로 낮게(벤치 무게보다 한참 가볍게)
  const lead = page.locator('.simple-row.first-card');
  check((await lead.locator('.name').textContent()).trim() === '인클라인 바벨프레스', '오늘 첫 운동: ' + await lead.locator('.name').textContent());
  const plan = (await lead.textContent()).replace(/\s+/g, ' ');
  const kg = Number((plan.match(/([\d.]+)\s*kg/) || [])[1]);
  check(kg >= 45 && kg <= 62.5, '인클라인 바벨프레스 무게가 이상합니다: ' + plan);
  const names = await page.evaluate(() => [...document.querySelectorAll('.simple-row .name')].map((node) => node.textContent.trim()));
  check(names.includes('중립그립 풀다운') && !names.includes('바벨 벤치프레스') && !names.includes('랫 풀다운'), '오늘 목록: ' + names.join(', '));
  // 카드를 닫으면 오늘 목록이 맨 위
  await page.locator('.block-news-ok').click();
  await shotBoth(page, shot, '3-today');

  // 3) 내 정보 › 프로그램 — 규칙 두 문장에 "두 과정마다 비슷한 종목으로"
  await tab(page, '내 정보');
  const rule = page.locator('.variety-rule');
  const ruleText = (await rule.textContent()).trim();
  check(ruleText === '같은 부위를 주마다 다른 종목으로 번갈아 하고, 몇 주마다 종목을 새로 고릅니다. 먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 보고, 두 과정마다 비슷한 종목으로 바꿨다가 다시 돌아옵니다.',
    '규칙: ' + ruleText);
  check((await page.locator('.refresh-open').textContent()).trim() === '보조 종목 새로 고르기 · 먼저 하는 큰 운동은 그대로', '새로 고르기 링크가 없습니다');
  await shotBoth(page, shot, '4-program', rule);
  // 보조 종목 새로 고르기 — 짝 메인은 그대로
  await page.locator('.refresh-open').click();
  await page.locator('dialog[open] .refresh-apply').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const refreshed = await saved(page);
  check(refreshed.program.templates[0].slots[0].exerciseId === 'incline-barbell-press', '새로 고르기가 메인을 바꿨습니다');
  check(JSON.stringify(refreshed.program.mainHomes) === JSON.stringify(after.program.mainHomes), '새로 고르기가 짝 기록을 지웠습니다');

  // 4) 5번째 과정 — 처음 종목으로 돌아온다(4번째 과정이 끝났다고 두고)
  await setBlock(page, {
    number: 4, startedOn: '2026-10-26', level: 'intermediate', transition: null, technicalIntroduced: null,
    deloadOn: null, firstStartedOn: '2026-07-06', monthsAtStart: 14,
  }, []);
  await reloadToday(page);
  const back = await saved(page);
  check(back.settings.block.number === 5, '5번째 과정으로 넘어가지 않았습니다');
  check(back.program.templates[0].slots[0].exerciseId === 'barbell-bench-press', '5번째 과정에 벤치로 돌아오지 않았습니다');
  check(!back.program.mainHomes, '돌아왔는데 짝 기록이 남았습니다');
  const backLabel = (await page.locator('.block-news .news-main-label').first().textContent()).trim();
  check(backLabel === '먼저 하는 큰 운동은 처음 종목으로 돌아옵니다', '돌아오는 카드 제목: ' + backLabel);
  check(/지난번 이 종목 기록에서 이어 갑니다/.test(await page.locator('.block-news .news-main-note').textContent()), '이어 간다는 말이 없습니다');
  // 오늘 첫 운동은 바벨 벤치프레스 — 석 달 전 지난번 기록(80kg × 8회)에서 이어 간다: "8회 → 9회 도전!"
  const backLead = (await page.locator('.simple-row.first-card').textContent()).replace(/\s+/g, ' ');
  check(/바벨 벤치프레스/.test(backLead) && /8회 → 9회 도전/.test(backLead), '돌아온 벤치: ' + backLead);
  await shotBoth(page, shot, '5-back', page.locator('.block-news'));
  await page.locator('.block-news-ok').click();
  await page.locator('.today-more').click();
  const benchRow = page.locator('.plan-row', { has: page.locator('.plan-name-btn', { hasText: '바벨 벤치프레스' }) }).first();
  const benchLine = (await benchRow.locator('.plan-sets').textContent()).replace(/\s+/g, ' ');
  check(/80\s*kg/.test(benchLine), '돌아온 벤치 무게가 지난번 80kg가 아닙니다: ' + benchLine);
}

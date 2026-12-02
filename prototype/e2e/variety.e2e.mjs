// 운동이 지루하지 않게 — 오늘 화면에 보조 종목이 언제 바뀌는지 한 줄, 짝수 주에는 작은 운동이 번갈아 할 종목으로(홀수 주는
// 원래 종목), 내 정보 › 프로그램에 규칙 한 줄과 "보조 종목 새로 고르기"(미리 보기 → 바꾸기 → 되돌리기).
import { check, onboard, tab, todayDetail } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
// 화요일 — 과정은 그 주 월요일(11월 30일)부터. 중급은 5주 쌓고 한 주 가볍게, 다음 과정은 1월 11일
const WEEK1 = '2026-12-01T18:00:00+09:00';
const WEEK2 = '2026-12-08T18:00:00+09:00';
const WEEK3 = '2026-12-15T18:00:00+09:00';

/** 오늘 화면(간단히)에 보이는 종목 이름 */
async function todayNames(page) {
  return page.evaluate(() => [...document.querySelectorAll('.simple-row .name')].map((node) => node.textContent.trim()));
}

function nameOf(page, id) {
  return page.evaluate((exerciseId) => window.FitEngine.EXERCISES.find((item) => item.id === exerciseId).name, id);
}

/** 저장소에 지난 운동 하루를 넣는다 — 블록을 이어 세게(2주 넘게 비면 1주차부터 다시 센다) */
async function addSession(page, date, exerciseId) {
  await page.evaluate(({ key, day, id }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.sessions = (saved.sessions || []).concat([{
      id: 'v-' + day, date: day, updatedAt: day + 'T10:00:00Z',
      sets: [1, 2, 3].map(() => ({ exerciseId: id, weightKg: 8, reps: 12, rir: 2 })),
    }]);
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, day: date, id: exerciseId });
}

/** 찍을 것을 화면 가운데로 — 아래에 붙은 시작 버튼에 가리지 않게 */
async function center(locator) {
  await locator.evaluate((node) => node.scrollIntoView({ block: 'center' }));
}

async function at390(page) { await page.setViewportSize({ width: 390, height: 844 }); }
async function at360(page) {
  await page.setViewportSize({ width: 360, height: 640 });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), '360px에서 가로로 넘칩니다');
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(WEEK1) });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });

  // 1) 오늘 화면 — 지금 종목이 언제까지인지 한 줄
  const line = page.locator('.variety-line');
  check(await line.count() === 1, '보조 종목이 바뀌는 날 한 줄이 없습니다');
  const hint = (await line.textContent()).trim();
  check(hint === '이번 과정 1주째 · 가볍게 하는 주를 지나 1월 11일부터 보조 종목이 바뀝니다', '한 줄: ' + hint);
  await center(line);
  await shot('1-hint-390');
  await at360(page);
  await center(line);
  await shot('1-hint-360');
  await at390(page);

  // 오늘(상체 A)의 작은 운동 하나 — 격주로 번갈아 할 종목이 있다
  const program = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).program, KEY);
  check(program.variety === 1, '프로그램에 격주 종목 판이 없습니다');
  const day = program.templates[0];
  const pair = day.slots.find((slot) => slot.role === 'isolation' && slot.alternate);
  check(pair, '상체 A에 격주로 번갈아 하는 자리가 없습니다: ' + JSON.stringify(day.slots));
  check(day.slots.every((slot) => !slot.alternate || slot.role === 'isolation'), '메인 · 보조 자리에 격주 종목이 있습니다');
  const main = await nameOf(page, pair.exerciseId);
  const other = await nameOf(page, pair.alternate.exerciseId);

  // 1주차(홀수) — 원래 종목. 자세히에는 "격주로 ○○와 번갈아 합니다"
  let names = await todayNames(page);
  check(names.includes(main) && !names.includes(other), `1주차에 ${main}이 아닙니다: ${names.join(', ')}`);
  await todayDetail(page);
  const mainRow = page.locator('.plan-row', { has: page.locator('.plan-name-btn', { hasText: main }) }).first();
  const mainAlt = (await mainRow.locator('.alt-line').textContent()).trim();
  check(mainAlt.startsWith('격주로 ' + other) && mainAlt.endsWith('번갈아 합니다'), '1주차 줄: ' + mainAlt);
  check(await page.locator('.variety-wrap .variety-line').count() === 1, '자세히에도 바뀌는 날 한 줄이 있어야 합니다');
  check(await page.locator('.variety-line').count() === 1, '바뀌는 날 줄이 두 번 나옵니다');
  // 간단히로 돌려 둔다
  await page.locator('.today-more').click();

  // 2) 2주차(짝수) — 그 자리가 번갈아 할 종목이다
  await addSession(page, '2026-12-01', pair.exerciseId);
  await page.clock.setSystemTime(new Date(WEEK2));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  names = await todayNames(page);
  check(names.includes(other) && !names.includes(main), `2주차에 ${other}이 아닙니다: ${names.join(', ')}`);
  check(/^이번 과정 2주째/.test((await page.locator('.variety-line').textContent()).trim()), '2주차 한 줄이 아닙니다');
  // 메인 · 보조는 그대로
  const mains = await Promise.all(day.slots.filter((slot) => slot.role !== 'isolation').map((slot) => nameOf(page, slot.exerciseId)));
  for (const name of mains) check(names.includes(name), `2주차에 메인 · 보조 ${name}이 빠졌습니다: ${names.join(', ')}`);
  await todayDetail(page);
  const altRow = page.locator('.plan-row', { has: page.locator('.plan-name-btn', { hasText: other }) }).first();
  const altLine = (await altRow.locator('.alt-line').textContent()).trim();
  check(altLine.startsWith('격주로 ' + main), '2주차 줄: ' + altLine);
  await center(altRow);
  await shot('2-week2-390');
  await at360(page);
  await center(altRow);
  await shot('2-week2-360');
  await at390(page);
  await page.locator('.today-more').click();

  // 3) 3주차(홀수) — 다시 원래 종목
  await addSession(page, '2026-12-08', pair.alternate.exerciseId);
  await page.clock.setSystemTime(new Date(WEEK3));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
  names = await todayNames(page);
  check(names.includes(main) && !names.includes(other), `3주차에 다시 ${main}이 아닙니다: ${names.join(', ')}`);
  check(/^이번 과정 3주째 · 가볍게 하는 주를 지나 1월 11일부터/.test((await page.locator('.variety-line').textContent()).trim()), '3주차 한 줄이 아닙니다');

  // 4) 내 정보 › 프로그램 — 규칙 한 줄 · 보조 종목 새로 고르기
  await tab(page, '내 정보');
  const rule = page.locator('.variety-rule');
  check(await rule.count() === 1, '프로그램 칸에 규칙 한 줄이 없습니다');
  const ruleText = (await rule.textContent()).trim();
  check(ruleText === '과정마다(5주) 보조 종목을 바꾸고, 작은 운동 몇 개는 격주로 번갈아 합니다. 메인 종목은 그대로 둬서 무게가 늘었는지 봅니다.', '규칙: ' + ruleText);
  const link = page.locator('.refresh-open');
  check((await link.textContent()).trim() === '보조 종목 새로 고르기 · 메인은 그대로', '새로 고르기 링크가 없습니다');
  await center(link);
  await shot('3-program-390');
  await at360(page);
  await center(link);
  await shot('3-program-360');
  await at390(page);

  const before = await page.evaluate((key) => JSON.stringify(JSON.parse(localStorage.getItem(key)).program), KEY);
  await link.click();
  const sheet = page.locator('dialog[open]');
  await sheet.locator('.refresh-change').first().waitFor();
  const changes = await sheet.locator('.refresh-change').count();
  check(changes >= 2, '바뀌는 종목이 너무 적습니다: ' + changes);
  check(/메인 종목과 지금 과정 · 주차는 그대로/.test(await sheet.textContent()), '시트에 메인 · 과정이 그대로라는 말이 없습니다');
  await shot('4-sheet-390');
  await at360(page);
  await shot('4-sheet-360');
  await at390(page);

  await sheet.locator('.refresh-apply').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const after = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).program, KEY);
  const old = JSON.parse(before);
  old.templates.forEach((template, d) => template.slots.forEach((slot, i) => {
    if (slot.role === 'primary') check(after.templates[d].slots[i].exerciseId === slot.exerciseId, `${template.name} 메인이 바뀌었습니다`);
  }));
  const moved = old.templates.flatMap((template, d) => template.slots.filter((slot, i) =>
    after.templates[d].slots[i] && after.templates[d].slots[i].exerciseId !== slot.exerciseId)).length;
  check(moved >= 2, '보조 종목이 안 바뀌었습니다');
  // 과정 · 주차는 그대로 — 오늘 화면의 한 줄이 같은 날을 말한다
  const block = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.block, KEY);
  check(block && block.startedOn === '2026-11-30' && block.number === 1, '과정이 바뀌었습니다: ' + JSON.stringify(block));
  const toast = page.locator('#pt-toast');
  check((await toast.textContent()).includes('보조 종목 ' + changes + '개를 바꿨습니다'), '바꾼 뒤 알림이 없습니다');

  // 되돌리기 — 바꾸기 전 프로그램 그대로
  await toast.locator('.undo-btn', { hasText: '되돌리기' }).click();
  const restored = await page.evaluate((key) => JSON.stringify(JSON.parse(localStorage.getItem(key)).program), KEY);
  check(restored === before, '되돌린 프로그램이 바꾸기 전과 다릅니다');
  await tab(page, '오늘');
  names = await todayNames(page);
  check(names.includes(main), '되돌린 뒤 오늘 종목이 원래대로가 아닙니다: ' + names.join(', '));
}

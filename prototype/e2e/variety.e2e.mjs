// 운동이 지루하지 않게 — 다음 주에는 같은 부위를 다른 종목으로. 메인은 그대로, 보조 · 작은 운동은 짝수 주에 번갈아 할 종목으로
// (홀수 주는 원래 종목). 오늘 화면에 "다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · … 그대로" 한 줄, 내 정보 › 프로그램에
// 규칙 두 문장과 "보조 종목 새로 고르기"(미리 보기 → 바꾸기 → 되돌리기). 앞 판(작은 운동만 짝)이면 보조 자리 짝만 한 번 채운다.
import { check, onboard, tab, todayDetail } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
// 화요일 — 과정은 그 주 월요일(11월 30일)부터. 중급은 5주 쌓고 한 주 가볍게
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

function savedProgram(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)).program, KEY);
}

/** 저장소에 지난 운동 하루를 넣는다 — 블록을 이어 세게(2주 넘게 비면 1주차부터 다시 센다) */
async function addSession(page, date, exerciseIds) {
  await page.evaluate(({ key, day, ids }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.sessions = (saved.sessions || []).concat([{
      id: 'v-' + day, date: day, updatedAt: day + 'T10:00:00Z',
      sets: ids.flatMap((id) => [1, 2, 3].map(() => ({ exerciseId: id, weightKg: 8, reps: 12, rir: 2 }))),
    }]);
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, day: date, ids: exerciseIds });
}

async function reloadToday(page) {
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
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

/** 오늘 목록을 두 크기로 — 위에서부터(제목 · 종목 칸 · 한 줄이 한 장에) */
async function shotList(page, shot, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(name + '-390');
  await at360(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(name + '-360');
  await at390(page);
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(WEEK1) });
  await page.goto(url);
  await onboard(page, { level: '중급', days: 4 });

  // 0) 앞 판(작은 운동만 짝이 있던 프로그램) — 다시 열면 보조 자리에만 짝이 붙고, 지금 종목 · 작은 운동 짝은 그대로
  const built = await savedProgram(page);
  check(built.variety === 2, '프로그램이 새 판이 아닙니다: ' + built.variety);
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.program.variety = 1;
    saved.program.templates.forEach((template) => template.slots.forEach((slot) => { if (slot.role === 'accessory') delete slot.alternate; }));
    localStorage.setItem(key, JSON.stringify(saved));
  }, KEY);
  await reloadToday(page);
  await tab(page, '내 정보');
  await tab(page, '오늘');
  const program = await savedProgram(page);
  check(program.variety === 2, '앞 판 프로그램을 채우지 않았습니다');
  built.templates.forEach((template, d) => template.slots.forEach((slot, i) => {
    const now = program.templates[d].slots[i];
    check(now.exerciseId === slot.exerciseId && now.sets === slot.sets, `${template.name} 종목이 바뀌었습니다: ${slot.exerciseId} → ${now.exerciseId}`);
    if (slot.role === 'isolation') check(JSON.stringify(now.alternate) === JSON.stringify(slot.alternate), `${template.name} 작은 운동 짝이 바뀌었습니다`);
    if (slot.role === 'primary') check(!now.alternate, `${template.name} 메인 ${slot.exerciseId}에 짝이 붙었습니다`);
  }));

  // 오늘(상체 A) — 보조 자리 하나 · 작은 운동 하나에 짝이 있다. 메인은 짝이 없다
  const day = program.templates[0];
  const accessory = day.slots.find((slot) => slot.role === 'accessory' && slot.alternate);
  const isolation = day.slots.find((slot) => slot.role === 'isolation' && slot.alternate);
  check(accessory && isolation, '상체 A에 번갈아 하는 보조 · 작은 운동이 없습니다: ' + JSON.stringify(day.slots));
  const primaries = await Promise.all(day.slots.filter((slot) => slot.role === 'primary').map((slot) => nameOf(page, slot.exerciseId)));
  const steady = await Promise.all(day.slots.filter((slot) => slot.role !== 'primary' && !slot.alternate).map((slot) => nameOf(page, slot.exerciseId)));
  const stays = [...primaries, ...steady];
  const shown = stays.length > 3 ? [...stays.slice(0, 3), '등'] : stays;
  // "… 랫 풀다운은 그대로" — 마지막 이름의 조사는 엔진 조사 규칙으로
  const staysText = shown.slice(0, -1).concat([await page.evaluate((word) => window.FitEngine.withParticle(word, '은/는'), shown[shown.length - 1])]).join(' · ') + ' 그대로';
  const pairs = [];
  for (const slot of [accessory, isolation]) pairs.push({ main: await nameOf(page, slot.exerciseId), other: await nameOf(page, slot.alternate.exerciseId) });

  // 1) 1주차(홀수) — 원래 종목, 한 줄은 "다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · 메인은 그대로".
  //    첫 운동을 마치기 전에는 없다(첫날에 다음 주 이야기는 아직이다) — 지난 금요일에 한 번 한 것으로 두고 다시 연다
  const line = page.locator('.variety-line');
  check(await line.count() === 0, '첫 운동 전인데 다음 주 이야기 한 줄이 있습니다');
  await addSession(page, '2026-11-27', program.templates[3].slots.map((slot) => slot.exerciseId));
  await reloadToday(page);
  check(await line.count() === 1, '다음 주 이야기 한 줄이 없습니다');
  const hint = (await line.textContent()).trim();
  check(hint === '다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · ' + staysText, '1주차 한 줄: ' + hint);
  check(!/\d+월|\d+일/.test(hint), '한 줄에 날짜가 있습니다: ' + hint);
  let names = await todayNames(page);
  for (const { main, other } of pairs) check(names.includes(main) && !names.includes(other), `1주차에 ${main}이 아닙니다: ${names.join(', ')}`);
  for (const name of primaries) check(names.includes(name), `1주차에 메인 ${name}이 없습니다`);
  await shotList(page, shot, '1-week1');
  await center(line);
  await shot('1-hint-390');
  await at360(page);
  await center(line);
  await shot('1-hint-360');
  await at390(page);

  // 자세히 — 보조 · 작은 운동 줄마다 "격주로 ○○와 번갈아 합니다", 메인 줄에는 없다
  await todayDetail(page);
  for (const { main, other } of pairs) {
    const row = page.locator('.plan-row', { has: page.locator('.plan-name-btn', { hasText: main }) }).first();
    const alt = (await row.locator('.alt-line').textContent()).trim();
    check(alt.startsWith('격주로 ' + other) && alt.endsWith('번갈아 합니다'), '1주차 줄: ' + alt);
  }
  const mainRow = page.locator('.plan-row', { has: page.locator('.plan-name-btn', { hasText: primaries[0] }) }).first();
  check(await mainRow.locator('.alt-line').count() === 0, '메인 줄에 번갈아 한다는 말이 있습니다');
  check(await page.locator('.variety-wrap .variety-line').count() === 1, '자세히에도 다음 주 한 줄이 있어야 합니다');
  check(await page.locator('.variety-line').count() === 1, '한 줄이 두 번 나옵니다');
  await page.locator('.today-more').click();

  // 2) 2주차(짝수) — 보조 · 작은 운동이 짝 종목, 메인은 그대로
  await addSession(page, '2026-12-01', day.slots.map((slot) => slot.exerciseId));
  await page.clock.setSystemTime(new Date(WEEK2));
  await reloadToday(page);
  names = await todayNames(page);
  for (const { main, other } of pairs) check(names.includes(other) && !names.includes(main), `2주차에 ${other}이 아닙니다: ${names.join(', ')}`);
  for (const name of [...primaries, ...steady]) check(names.includes(name), `2주차에 ${name}이 빠졌습니다: ${names.join(', ')}`);
  const hint2 = (await page.locator('.variety-line').textContent()).trim();
  check(hint2 === '지난주와 다른 종목으로 합니다 · ' + staysText, '2주차 한 줄: ' + hint2);
  await shotList(page, shot, '2-week2');
  await todayDetail(page);
  const altRow = page.locator('.plan-row', { has: page.locator('.plan-name-btn', { hasText: pairs[0].other }) }).first();
  check((await altRow.locator('.alt-line').textContent()).trim().startsWith('격주로 ' + pairs[0].main), '2주차 보조 줄이 원래 종목을 말하지 않습니다');
  await center(altRow);
  await shot('2-week2-detail-390');
  await page.locator('.today-more').click();

  // 3) 3주차(홀수) — 다시 원래 종목
  await addSession(page, '2026-12-08', day.slots.map((slot) => (slot.alternate ? slot.alternate.exerciseId : slot.exerciseId)));
  await page.clock.setSystemTime(new Date(WEEK3));
  await reloadToday(page);
  names = await todayNames(page);
  for (const { main, other } of pairs) check(names.includes(main) && !names.includes(other), `3주차에 다시 ${main}이 아닙니다: ${names.join(', ')}`);
  check((await page.locator('.variety-line').textContent()).trim() === hint, '3주차 한 줄이 1주차와 다릅니다');

  // 4) 내 정보 › 프로그램 — 규칙 두 문장 · 보조 종목 새로 고르기
  await tab(page, '내 정보');
  const rule = page.locator('.variety-rule');
  check(await rule.count() === 1, '프로그램 칸에 규칙이 없습니다');
  const ruleText = (await rule.textContent()).trim();
  // 중급 · 바꿀 짝이 있는 헬스장 — 메인도 두 과정마다 비슷한 종목으로 바뀐다는 말이 둘째 문장에(mainvariant.e2e)
  check(ruleText === '같은 부위를 주마다 다른 종목으로 번갈아 하고, 몇 주마다 종목을 새로 고릅니다. 먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 보고, 두 과정마다 비슷한 종목으로 바꿨다가 다시 돌아옵니다.', '규칙: ' + ruleText);
  const link = page.locator('.refresh-open');
  check((await link.textContent()).trim() === '보조 종목 새로 고르기 · 먼저 하는 큰 운동은 그대로', '새로 고르기 링크가 없습니다');
  await center(rule);
  await shot('3-program-390');
  await at360(page);
  await center(rule);
  await shot('3-program-360');
  await at390(page);

  const before = JSON.stringify(await savedProgram(page));
  await link.click();
  const sheet = page.locator('dialog[open]');
  await sheet.locator('.refresh-change').first().waitFor();
  const rows = await sheet.locator('.refresh-change').count();
  check(rows >= 2, '바뀌는 자리가 너무 적습니다: ' + rows);
  check(await sheet.locator('.alt-change').count() >= 2, '격주 짝이 바뀌는 줄이 없습니다');
  const count = Number(((await sheet.locator('.refresh-count').textContent()).match(/(\d+)개/) || [])[1]);
  check(count > rows, `바뀌는 종목 수(${count})가 자리 수(${rows})보다 많아야 합니다 — 짝도 셉니다`);
  check(/먼저 하는 큰 운동과 지금 과정 · 주차는 그대로/.test(await sheet.textContent()), '시트에 메인 · 과정이 그대로라는 말이 없습니다');
  await shot('4-sheet-390');
  await at360(page);
  await shot('4-sheet-360');
  await at390(page);

  await sheet.locator('.refresh-apply').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const after = await savedProgram(page);
  const old = JSON.parse(before);
  old.templates.forEach((template, d) => template.slots.forEach((slot, i) => {
    if (slot.role === 'primary') {
      check(after.templates[d].slots[i].exerciseId === slot.exerciseId, `${template.name} 메인이 바뀌었습니다`);
      check(!after.templates[d].slots[i].alternate, `${template.name} 메인에 짝이 붙었습니다`);
    }
  }));
  const moved = old.templates.flatMap((template, d) => template.slots.filter((slot, i) =>
    after.templates[d].slots[i] && after.templates[d].slots[i].exerciseId !== slot.exerciseId)).length;
  check(moved >= 2, '보조 종목이 안 바뀌었습니다');
  check(after.templates.some((template) => template.slots.some((slot) => slot.role === 'accessory' && slot.alternate)), '새로 고른 보조 자리에 짝이 없습니다');
  // 과정 · 주차는 그대로
  const block = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.block, KEY);
  check(block && block.startedOn === '2026-11-30' && block.number === 1, '과정이 바뀌었습니다: ' + JSON.stringify(block));
  const toast = page.locator('#pt-toast');
  check((await toast.textContent()).includes('보조 종목 ' + count + '개를 바꿨습니다'), '바꾼 뒤 알림이 없습니다: ' + await toast.textContent());

  // 되돌리기 — 바꾸기 전 프로그램 그대로
  await toast.locator('.undo-btn', { hasText: '되돌리기' }).click();
  const restored = JSON.stringify(await savedProgram(page));
  check(restored === before, '되돌린 프로그램이 바꾸기 전과 다릅니다');
  await tab(page, '오늘');
  names = await todayNames(page);
  check(names.includes(pairs[0].main), '되돌린 뒤 오늘 종목이 원래대로가 아닙니다: ' + names.join(', '));
}


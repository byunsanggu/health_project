// 운동 추가 — "운동 추가하기도 있어?" 오늘 목록 맨 아래(간단히 · 자세히 둘 다)와 운동 중 목록 창 맨 아래에 같은 "＋ 운동 추가" 한 줄.
//   창은 "운동 추가 · 오늘만" — 부위별로 묶어 보여 준다(가슴은 가슴끼리, 등은 등끼리, 오늘 쓰는 부위가 앞). 부위 칩으로 한 부위만 보고,
//   검색칸에 "레그"를 끝까지 칠 수 있다(전에는 한 글자마다 칸이 새로 생겨 "레"만 남았다).
//   · 편집(휴식 · 묶기)에는 "종목 추가"가 없다 — 오늘 화면에 같은 일을 하는 버튼이 둘이 아니다
//   · 운동 중(혼자 · PT) — "1 / 7"을 누르면 목록 창, 맨 아래 "＋ 운동 추가"로 넣으면 맨 뒤에 붙어 "1 / 8"이 되고, 하던 운동 · 세트는 그대로
import { begin, check, choosePt, doneSet, focusPhase, onboard, ptMenu, restGuideOff, runUntil, skipRest, threeShots, todayDetail } from './lib.mjs';

const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const total = async (page, root) => Number(((await text(page, root + ' .progress-count')).match(/\/\s*(\d+)/) || [])[1]);

/** 열린 운동 추가 창에서 이름으로 찾아 하나 넣는다 */
async function addByName(page, query, pattern) {
  await page.locator('dialog[open] input[type=search]').fill(query);
  await page.locator('dialog[open] .add-lift-row', { hasText: pattern }).first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);

  /* ── 1) 오늘 · 간단히 보기 — 목록 맨 아래 "＋ 운동 추가" 한 줄 ─────────────── */
  check(await page.locator('.today-more[aria-expanded="false"]').count() === 1, '오늘이 간단히 보기로 열리지 않았습니다');
  const row = page.locator('#screen .add-lift-open');
  check(await row.count() === 1 && (await text(page, '#screen .add-lift-open')) === '＋ 운동 추가', '간단히 보기에 운동 추가 줄이 없습니다');
  // 오늘 목록(작은 그림 줄) 바로 아래
  const stripBottom = await page.locator('.today-strip').evaluate((node) => node.getBoundingClientRect().bottom);
  check((await row.boundingBox()).y >= stripBottom, '운동 추가 줄이 오늘 목록 아래가 아닙니다');
  await row.scrollIntoViewIfNeeded();
  await threeShots(page, shot, '1-today-row');
  const before = (await page.locator('.today-sub').first().textContent()).match(/(\d+)개/)[1];
  await row.click();
  // 창 이름은 "운동 추가", 꼬리표는 "오늘만"
  check(await text(page, 'dialog[open] .modal-head h3') === '운동 추가', '창 이름: ' + await text(page, 'dialog[open] .modal-head h3'));
  check((await text(page, 'dialog[open] .modal-head')).includes('오늘만'), '창 꼬리표에 오늘만이 없습니다');

  const groups = (await page.locator('dialog .add-lift-group > span:first-child').allTextContents()).map((one) => one.trim());
  check(groups.length >= 5, '부위 묶음: ' + groups.join(', '));
  check(new Set(groups).size === groups.length, '같은 부위가 두 번 나옵니다: ' + groups.join(', '));
  // 오늘(상체 A) 쓰는 부위가 하체보다 앞
  check(groups.indexOf('가슴') < groups.indexOf('하체') && groups.indexOf('등') < groups.indexOf('하체'), '오늘 부위가 뒤에 있습니다: ' + groups.join(', '));
  await shot('1-groups');

  // 등만 — 등 · 승모근 종목만 남는다
  await page.locator('dialog .add-lift-regions .chip', { hasText: '등' }).click();
  check((await page.locator('dialog .add-lift-group').count()) === 1, '등을 골랐는데 다른 묶음도 보입니다');
  const details = await page.locator('dialog .add-lift-row .plan-sets').allTextContents();
  check(details.every((one) => !/가슴|삼각근|이두|삼두|대퇴|햄스트링|복근/.test(one)), '등 묶음에 다른 부위: ' + details.join(', '));
  await page.locator('dialog .add-lift-regions .chip', { hasText: '전체' }).click();

  // 검색 — 끝까지 쳐지고, 찾은 것을 넣을 수 있다
  await page.locator('dialog input[type=search]').click();
  await page.keyboard.type('레그프레스', { delay: 40 });
  check(await page.locator('dialog input[type=search]').inputValue() === '레그프레스', '검색칸 글자가 끊깁니다: ' + await page.locator('dialog input[type=search]').inputValue());
  check(await page.evaluate(() => document.activeElement && document.activeElement.type === 'search'), '치는 중에 검색칸이 커서를 잃었습니다');
  await page.locator('dialog .add-lift-row', { hasText: /^레그프레스/ }).first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const names = await page.locator('.plan-row .name').allTextContents();
  check(names.some((name) => /^레그프레스(추가)?$/.test(name.trim())), '넣은 종목이 목록에 없습니다: ' + names.join(', '));
  check(Number((await page.locator('.today-sub').first().textContent()).match(/(\d+)개/)[1]) === Number(before) + 1, '넣었는데 오늘 개수가 그대로입니다');

  /* ── 2) 자세히 보기 — 목록 맨 아래 같은 한 줄 · 편집에는 "종목 추가"가 없다 ─────────────── */
  await todayDetail(page);
  check(await page.locator('#screen .add-lift-open').count() === 1, '자세히 보기 목록 맨 아래에 운동 추가 줄이 없습니다');
  const lastRow = await page.locator('.plan-row').last().evaluate((node) => node.getBoundingClientRect().bottom);
  check((await page.locator('#screen .add-lift-open').boundingBox()).y >= lastRow, '자세히 보기의 운동 추가 줄이 목록 아래가 아닙니다');
  await page.locator('.list-edit').click();
  const tools = await page.locator('.head-actions .demo-open').allTextContents();
  check(!tools.some((one) => /추가/.test(one)), '편집에 추가 버튼이 또 있습니다: ' + tools.join(', '));
  await page.locator('.list-edit').click();
  await page.locator('.today-more').click();

  /* ── 3) 혼자 운동 중 — "1 / 8" 눌러 목록 창 → ＋ 운동 추가 → "1 / 9", 하던 세트 그대로 ─────────────── */
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  await doneSet(page);
  await skipRest(page);
  const soloName = await text(page, '#solo-stage .stage-name');
  const soloSet = await text(page, '#solo-stage .stage-set-label');
  const soloTotal = await total(page, '#solo-stage');
  await page.locator('#solo-stage .stage-progress').click();
  await page.locator('dialog[open] .focus-list').waitFor();
  check(await page.locator('dialog[open] .focus-list-add .add-lift-open').count() === 1, '혼자 운동 목록 창에 운동 추가 줄이 없습니다');
  await threeShots(page, shot, '2-solo-list-row');
  await page.locator('dialog[open] .add-lift-open').click();
  check(await text(page, 'dialog[open] .modal-head h3') === '운동 추가', '운동 중 창 이름: ' + await text(page, 'dialog[open] .modal-head h3'));
  await addByName(page, '케이블 컬', /^케이블 컬/);
  check(await total(page, '#solo-stage') === soloTotal + 1, `혼자 운동 개수가 ${soloTotal} → ${await total(page, '#solo-stage')}입니다(하나 늘어야 합니다)`);
  check(await text(page, '#solo-stage .stage-name') === soloName && await text(page, '#solo-stage .stage-set-label') === soloSet, '넣었더니 하던 운동 · 세트가 바뀌었습니다');
  await page.locator('#solo-stage .stage-progress').click();
  const listed = (await page.locator('dialog[open] .focus-list-row .name').allTextContents()).map((one) => one.trim());
  check(listed[listed.length - 1] === '케이블 컬', '넣은 운동이 목록 맨 뒤가 아닙니다: ' + listed.join(', '));
  await page.locator('dialog[open] .modal-close').first().click();

  /* ── 4) PT 중 — 쉬는 동안 목록 창 → ＋ 운동 추가 → 개수 하나 늘고 PT는 하던 그대로 ─────────────── */
  await page.clock.setSystemTime(new Date('2026-10-23T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep', { maxMs: 10000, stepMs: 500 });
  await ptMenu(page, '몸 풀기 건너뛰기');
  await runUntil(page, ['warm', 'count', 'ready'], { maxMs: 60000, stepMs: 1000 });
  // 워밍업은 넘기고, 첫 본세트를 세기 시작하면 바로 끝내서 쉬는 화면으로
  for (let i = 0; i < 400 && await focusPhase(page) !== 'rest'; i += 1) {
    const phase = await focusPhase(page);
    if (phase === 'ask') await page.locator('#focus .focus-feels button').nth(1).click();
    else if (phase === 'warm') await ptMenu(page, '워밍업 건너뛰기').catch(() => {});
    else if (phase === 'ready') await page.locator('#focus .focus-go').click().catch(() => {});
    else if (phase === 'count' && /^\d+$/.test(await text(page, '#focus-num'))) await page.locator('#focus .focus-go').click();
    await page.clock.runFor(500);
  }
  check(await focusPhase(page) === 'rest', 'PT 쉬는 화면이 나오지 않았습니다: ' + await focusPhase(page));
  const ptName = await text(page, '#focus .focus-name');
  const ptTotal = await total(page, '#focus');
  await page.locator('#focus .focus-back').click();
  await page.locator('dialog[open] .focus-list').waitFor();
  check(await page.locator('dialog[open] .focus-list-add .add-lift-open').count() === 1, 'PT 목록 창에 운동 추가 줄이 없습니다');
  await threeShots(page, shot, '3-pt-list-row');
  await page.locator('dialog[open] .add-lift-open').click();
  await addByName(page, '케이블 컬', /^케이블 컬/);
  check(await total(page, '#focus') === ptTotal + 1, `PT 운동 개수가 ${ptTotal} → ${await total(page, '#focus')}입니다(하나 늘어야 합니다)`);
  check(await focusPhase(page) === 'rest' && await text(page, '#focus .focus-name') === ptName, '넣었더니 PT가 하던 자리를 떠났습니다: ' + await focusPhase(page) + ' · ' + await text(page, '#focus .focus-name'));
}

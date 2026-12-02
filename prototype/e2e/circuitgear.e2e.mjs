// 서킷 — 있는 기구만 · 시간 대신 개수.
//   헬스장 유형을 "대형 · 프랜차이즈"(기구 전부)로 고른 사람: 카드의 준비물 줄 밑 "없는 기구가 있어요" → 오늘 쓰는 기구마다
//   "없어요" → "빼고 다시 짜기"를 누르면 내 헬스장 기구에서 빠지고(근력 운동도 같이) 서킷을 다시 짠다. 알림의 "되돌리기"로
//   되살린다. 자리 만들기에도 같은 링크 — 본 운동 전이라 그 자리에서 다시 짜고 새 준비물로 자리 만들기를 잇는다.
//   하고 쉬기는 근력 · 맨몸 동작을 "12개 · 20초 안에"처럼 개수로(플랭크 · 유산소는 그대로 시간), 말도 "… 12개".
//   360×640 · 390×844에서 가로로 밀리지 않는다.
import { check, gymTab, onboard, pickCircuitFormat, tab, walkWizard } from './lib.mjs';

const START = Date.parse('2026-11-23T18:00:00+09:00'); // 월요일 — 서킷 위주의 서킷 날

const text = async (page, selector) => ((await page.locator(selector).first().textContent()) || '').trim();
const phase = (page) => page.evaluate(() => document.getElementById('focus').dataset.phase);
const said = (page) => page.evaluate(() => window.__said.join(' | '));

/** 지금 헬스장 기구(저장된 것) */
const storedGear = (page) => page.evaluate(() => {
  const saved = JSON.parse(localStorage.getItem('volume-coach.proto.state'));
  const book = saved && saved.settings && saved.settings.gymBook;
  const gym = book && book.gyms.find((item) => item.id === book.activeId);
  return gym ? gym.equipmentIds : null;
});

async function noSideScroll(page, label) {
  const over = await page.evaluate(() => {
    const doc = document.documentElement;
    const nodes = [doc, document.getElementById('focus'), document.getElementById('screen'), document.querySelector('dialog[open]')];
    return nodes.filter(Boolean).filter((node) => !node.hidden && node.scrollWidth > node.clientWidth + 1)
      .map((node) => (node.id || node.tagName) + ' ' + node.scrollWidth + '>' + node.clientWidth);
  });
  check(over.length === 0, label + ': 가로로 밀립니다 ' + over.join(', '));
}

/** 두 화면 크기에서 가로로 밀리지 않는지 보고 찍은 뒤 390×844로 돌아온다 */
async function bothSizes(page, label, shot, name, scrollTo) {
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    if (scrollTo) await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'center' }), scrollTo);
    await noSideScroll(page, size.width + '×' + size.height + ' ' + label);
    if (shot) await shot(name + '-' + size.width);
  }
}

/** 몸 풀기 · 근력 파트를 건너뛰고 자리 만들기까지 */
async function toSetup(page) {
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  for (let guard = 0; guard < 4 && await phase(page) !== 'circuit-setup'; guard += 1) await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-setup"]');
}

/** 서킷을 그만두고 오늘 화면으로 */
async function stopCircuit(page) {
  await page.locator('.circuit-menu').click();
  await page.locator('dialog[open] .circuit-menu-stop').click();
  await page.locator('dialog[open] .circuit-stop').click();
  await page.waitForSelector('#focus[hidden]', { state: 'attached' });
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(START) });
  await page.goto(url);
  // 체력 기르기 · 서킷 위주 — 오늘 화면이 서킷 날(온몸)
  await walkWizard(page, { until: 'goal' });
  await page.locator('.goal-persona[data-persona="crossfit"]').click();
  await page.locator('.ob-circuit-style button', { hasText: '서킷 위주' }).click();
  await onboard(page, { days: 4 });

  // 0) 헬스장 유형을 "대형 · 프랜차이즈"로 — 기구 전부(케틀벨 · 로잉머신 · 천국의 계단까지 있다고 본다)
  await gymTab(page);
  await page.locator('.gym-here').getByRole('button', { name: '기구 고치기' }).click();
  await page.locator('dialog .chip-row .pick', { hasText: '대형 · 프랜차이즈' }).click();
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check((await storedGear(page)).includes('kettlebells'), '대형 · 프랜차이즈인데 케틀벨이 없습니다');
  await tab(page, '오늘');
  await page.waitForSelector('.circuit-card, .circuit-swap-link');
  if (!(await page.locator('.circuit-card').count())) await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();

  // 1) 카드 — 준비물 줄 바로 밑 조용한 링크. 케틀벨을 쓰는 서킷이 나올 때까지 방식을 골라 본다(없으면 목록 첫 기구로)
  check((await text(page, '.circuit-gear-link')) === '없는 기구가 있어요', '카드에 "없는 기구가 있어요"가 없습니다');
  check(await page.evaluate(() => document.querySelector('.circuit-kit').nextElementSibling?.classList.contains('circuit-gear-link')), '링크가 준비물 줄 바로 밑이 아닙니다');
  let dropFirst = null;
  const formats = ['하고 쉬기', '시간 안에 최대한', '빨리 끝내기', '1분마다', '한 바퀴마다 늘리기', '긴 목록 한 번에'];
  for (let guard = 0; guard <= formats.length && !dropFirst; guard += 1) {
    await page.locator('.circuit-gear-link').click();
    await page.locator('dialog[open] .circuit-gear-list').waitFor();
    if (await page.locator('dialog[open] .circuit-gear-toggle[data-gear="kettlebells"]').count()) dropFirst = 'kettlebells';
    await page.locator('dialog[open] .circuit-gear-cancel').click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    if (!dropFirst && guard < formats.length) await pickCircuitFormat(page, formats[guard]);
  }
  const kitBefore = await text(page, '.circuit-kit');
  await page.evaluate(() => document.querySelector('.circuit-kit').scrollIntoView({ block: 'center' }));
  await shot('1-card-gear-link');
  await bothSizes(page, '카드', shot, '1-card-gear-link', '.circuit-kit');

  // 2) 한 장 — 오늘 쓰는 기구마다 "없어요"(준비물이 먼저, 그다음 몸 풀기 · 근력 파트 · 두 번째 블록의 기계). 매트는 없다
  await page.locator('.circuit-gear-link').click();
  await page.locator('dialog[open] .circuit-gear-list').waitFor();
  const names = (await page.locator('dialog[open] .circuit-gear-name').allTextContents()).map((name) => name.trim());
  if (!dropFirst) dropFirst = await page.locator('dialog[open] .circuit-gear-toggle').first().getAttribute('data-gear');
  const firstName = (await text(page, `dialog[open] .circuit-gear-row[data-gear="${dropFirst}"] .circuit-gear-name`));
  check(!names.some((name) => /매트/.test(name)), '목록에 매트가 있습니다');
  check(names.some((name) => ['러닝머신', '실내 자전거', '로잉머신', '천국의 계단', '일립티컬'].includes(name)), '본 운동 밖의 유산소 기계가 목록에 없습니다: ' + names.join(', '));
  const wheres = await page.locator('dialog[open] .circuit-gear-where').allTextContents();
  check(wheres.every((line) => line.trim().length > 0), '어디에 쓰는지 줄이 빈 칸이 있습니다');
  check(await page.locator('dialog[open] .circuit-gear-apply').isDisabled(), '아무것도 안 골랐는데 "빼고 다시 짜기"가 눌립니다');
  const bell = page.locator(`dialog[open] .circuit-gear-toggle[data-gear="${dropFirst}"]`);
  await bell.click();
  check(await bell.getAttribute('aria-pressed') === 'true', '"없어요"가 눌리지 않았습니다');
  check(await page.locator(`dialog[open] .circuit-gear-row.off[data-gear="${dropFirst}"]`).count() === 1, '없다고 고른 줄이 흐려지지 않습니다');
  check(await page.locator('dialog[open] .circuit-gear-apply').isEnabled(), '고른 뒤에도 "빼고 다시 짜기"가 안 눌립니다');
  await shot('2-gear-sheet');
  await bothSizes(page, '없는 기구 한 장', shot, '2-gear-sheet');

  // 3) 빼고 다시 짜기 — 내 헬스장 기구에서 빠지고, 서킷을 다시 짠다(준비물에 케틀벨 없음), 알림 + 되돌리기
  await page.locator('dialog[open] .circuit-gear-apply').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(!(await storedGear(page)).includes(dropFirst), firstName + ' — 내 헬스장 기구에서 빠지지 않았습니다');
  check(!(await text(page, '.circuit-kit')).includes(firstName), '다시 짠 준비물에 뺀 기구가 남았습니다: ' + await text(page, '.circuit-kit'));
  if (dropFirst === 'kettlebells') {
    check(!(await page.locator('.circuit-card .circuit-move-name').allTextContents()).some((name) => name.includes('케틀벨')), '다시 짠 서킷에 케틀벨 동작이 남았습니다');
  }
  const particle = /[가-힣]/.test(firstName.slice(-1)) && (firstName.slice(-1).charCodeAt(0) - 0xac00) % 28 ? '을' : '를';
  check((await text(page, '#pt-toast span')) === firstName + particle + ' 내 헬스장 기구에서 뺐습니다', '알림 글이 다릅니다: ' + await text(page, '#pt-toast span'));
  // 목록을 다시 열면 뺀 기구는 없다
  if (await page.locator('.circuit-gear-link').count()) {
    await page.locator('.circuit-gear-link').click();
    await page.locator('dialog[open] .circuit-gear-list').waitFor();
    check(await page.locator(`dialog[open] .circuit-gear-row[data-gear="${dropFirst}"]`).count() === 0, '다시 연 목록에 뺀 기구가 남았습니다');
    await page.locator('dialog[open] .circuit-gear-cancel').click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  }
  check((await text(page, '#pt-toast .undo-btn')) === '되돌리기', '알림에 되돌리기가 없습니다');
  await page.evaluate(() => document.querySelector('.circuit-kit').scrollIntoView({ block: 'center' }));
  await shot('3-card-after-drop');
  // 되돌리기 — 기구가 돌아오고 다시 케틀벨이 나온다
  await page.locator('#pt-toast .undo-btn').click();
  check((await storedGear(page)).includes(dropFirst), '되돌리기로 ' + firstName + '이(가) 돌아오지 않았습니다');
  check((await text(page, '.circuit-kit')) === kitBefore, '되돌리기 뒤 준비물이 처음과 다릅니다: ' + await text(page, '.circuit-kit'));

  // 4) 자리 만들기 — 같은 링크. 빼면 그 자리에서 다시 짜고 새 준비물로 자리 만들기를 잇는다
  await toSetup(page);
  const setupKit = await text(page, '#focus .circuit-setup-kit');
  check((await text(page, '#focus .circuit-gear-link')) === '없는 기구가 있어요', '자리 만들기에 "없는 기구가 있어요"가 없습니다');
  await shot('4a-setup-link');
  await bothSizes(page, '자리 만들기', shot, '4a-setup-link');
  await page.locator('#focus .circuit-gear-link').click();
  await page.locator('dialog[open] .circuit-gear-list').waitFor();
  check((await page.evaluate(() => document.getElementById('focus').dataset.paused)) === '1', '한 장을 여는 동안 자리 만들기 시계가 멈추지 않았습니다');
  // 준비물 첫 줄(케틀벨이 있으면 케틀벨)을 뺀다
  const dropId = await page.locator('dialog[open] .circuit-gear-toggle[data-gear="kettlebells"]').count() ? 'kettlebells'
    : await page.locator('dialog[open] .circuit-gear-toggle').first().getAttribute('data-gear');
  const dropName = (await page.locator(`dialog[open] .circuit-gear-row[data-gear="${dropId}"] .circuit-gear-name`).textContent()).trim();
  await page.locator(`dialog[open] .circuit-gear-toggle[data-gear="${dropId}"]`).click();
  await page.locator('dialog[open] .circuit-gear-apply').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(await phase(page) === 'circuit-setup', '기구를 뺐는데 자리 만들기를 벗어났습니다: ' + await phase(page));
  check((await page.evaluate(() => document.getElementById('focus').dataset.paused)) === '0', '다시 짠 뒤 자리 만들기가 멈춰 있습니다');
  const setupAfter = await text(page, '#focus .circuit-setup-kit');
  check(!setupAfter.includes(dropName), '자리 만들기 준비물에 뺀 기구가 남았습니다: ' + setupAfter);
  check(setupAfter !== setupKit || !setupKit.includes(dropName), '자리 만들기 준비물이 그대로입니다');
  check(!(await storedGear(page)).includes(dropId), '자리 만들기에서 뺀 기구가 내 헬스장 기구에 남았습니다');
  check(/^.+(을|를) 내 헬스장 기구에서 뺐습니다$/.test(await text(page, '#pt-toast span')), '자리 만들기 알림이 다릅니다: ' + await text(page, '#pt-toast span'));
  const setupLeft = Number(await text(page, '#circuit-badge-num'));
  check(setupLeft >= 15 && setupLeft <= 60, '자리 만들기 초가 다시 시작하지 않았습니다: ' + setupLeft);
  await shot('4-setup-after-drop');
  await bothSizes(page, '자리 만들기 다시 짠 뒤', shot, '4-setup-after-drop');
  // 다 모았어요 → 동작 연습 · 본 운동이 새 기구로(뺀 기구를 쓰는 동작 없음)
  await page.locator('.circuit-setup-done').click();
  await page.waitForSelector('#focus[data-phase="circuit-practice"], #focus[data-phase="circuit-ready"]');
  if (await phase(page) === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');
  await stopCircuit(page);
  // 되살려 둔다(뒤 시험이 같은 기구로)
  await page.evaluate(() => { const toast = document.querySelector('#pt-toast .undo-btn'); if (toast) toast.click(); });

  // 5) 하고 쉬기 — 근력 · 맨몸 동작은 "N개 · 20초 안에"(플랭크 · 유산소는 시간), 말도 개수로
  await page.locator('.circuit-card').waitFor();
  await pickCircuitFormat(page, '하고 쉬기');
  check((await text(page, '.circuit-format')).startsWith('하고 쉬기'), '하고 쉬기가 나오지 않습니다');
  const work = Number((await text(page, '.circuit-main-label')).match(/(\d+)초씩/)[1]);
  const amounts = (await page.locator('.circuit-card .circuit-moves:not(.circuit-lifts):not(.circuit-extra-moves):not(.circuit-finisher-moves):not(.circuit-bookend) .circuit-move-amount').allTextContents()).map((line) => line.trim());
  check(amounts.length >= 3, '하고 쉬기 동작이 없습니다');
  const repsRe = new RegExp(`^\\d+개 · ${work}초 안에`);
  check(amounts.some((line) => repsRe.test(line)), `하고 쉬기에 "N개 · ${work}초 안에"가 없습니다: ` + amounts.join(' / '));
  check(amounts.every((line) => repsRe.test(line) || new RegExp(`^${work}초 동안`).test(line)), '개수도 시간도 아닌 분량이 있습니다: ' + amounts.join(' / '));
  check(/초 안에 정한 개수를 하고/.test(await text(page, '.circuit-how')), '하고 쉬기 설명이 개수를 말하지 않습니다: ' + await text(page, '.circuit-how'));
  await page.evaluate(() => document.querySelector('.circuit-main-label').scrollIntoView({ block: 'start' }));
  await shot('5a-card-intervals');
  await toSetup(page);
  await page.locator('.circuit-setup-done').click();
  await page.waitForSelector('#focus[data-phase="circuit-practice"], #focus[data-phase="circuit-ready"]');
  if (await phase(page) === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  // 개수로 하는 동작이 나올 때까지(한 구간 = 운동 + 쉬기씩 시계를 넘긴다)
  let shown = '';
  for (let guard = 0; guard < 5; guard += 1) {
    shown = await text(page, '#focus .circuit-amount-num');
    if (/^\d+개$/.test(shown) && !/쉬고/.test(await text(page, '.focus-pos'))) break;
    // 다음 운동 구간 시작까지(쉬기 동안 넘긴다)
    for (let tick = 0; tick < 12 && await text(page, '#focus .circuit-amount-num') === shown; tick += 1) await page.clock.runFor(5000);
    for (let tick = 0; tick < 12 && /쉬고/.test(await text(page, '.focus-pos')); tick += 1) await page.clock.runFor(5000);
  }
  check(/^\d+개$/.test(shown), '본 운동에 개수가 크게 나오지 않습니다: ' + shown);
  const tail = await page.locator('#focus .circuit-amount .focus-what-tail').allTextContents();
  check(tail.some((line) => line.trim().startsWith(`${work}초 안에`)), '개수 옆에 "' + work + '초 안에"가 없습니다: ' + tail.join(' / '));
  check(tail.some((line) => line.includes('다 하면 남은 시간은 쉽니다')), '일찍 끝내면 쉰다는 한마디가 없습니다: ' + tail.join(' / '));
  await shot('5-interval-reps');
  await bothSizes(page, '하고 쉬기 개수', shot, '5-interval-reps');
  // 쉬기에 들어가면 다음 동작을 말한다 — 개수로 하는 동작이면 "… N개."(숫자 조각 "여덟 개"가 이미 있다)
  for (let guard = 0; guard < 16 && !/\d+개\./.test(await said(page)); guard += 1) await page.clock.runFor(5000);
  check(/\d+개\./.test(await said(page)), '다음 동작 말이 개수가 아닙니다: ' + await said(page));
  // 동작 옆 바꾸기 버튼은 없다
  check(await page.locator('.circuit-swap-move').count() === 0, '동작 옆에 바꾸기 버튼이 있습니다');

  // 6) ⋯ › 이 기구가 없어요 — 기구를 쓰는 동작이 나올 때까지 시계를 넘기고, 누르면 내 헬스장 기구에서 빼고 그 자리에서 바꾼다
  let menuGear = 0;
  for (let guard = 0; guard < 8 && !menuGear; guard += 1) {
    await page.locator('.circuit-menu').click();
    await page.locator('dialog[open] .circuit-menu-stop').waitFor();
    menuGear = await page.locator('dialog[open] .circuit-menu-nogear').count();
    if (menuGear) break;
    await page.locator('dialog[open] .modal-close').click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    const was = await text(page, '.focus-name-text');
    for (let tick = 0; tick < 20 && await text(page, '.focus-name-text') === was; tick += 1) await page.clock.runFor(5000);
  }
  check(menuGear === 1, '기구를 쓰는 동작인데 ⋯에 "이 기구가 없어요"가 없습니다');
  check((await text(page, 'dialog[open] .circuit-menu-swap .name')) === '다른 동작으로 바꾸기', '⋯에 다른 동작으로 바꾸기가 없습니다');
  await page.evaluate(() => document.querySelector('dialog[open] .circuit-menu-nogear').scrollIntoView({ block: 'center' }));
  await shot('6a-menu-nogear');
  const gearBefore = await storedGear(page);
  const moveBefore = await text(page, '.focus-name-text');
  await page.locator('dialog[open] .circuit-menu-nogear').click();
  // 기구가 여럿(덤벨 · 벤치)이면 무엇이 없는지 고르는 한 장
  if (await page.locator('dialog[open] .circuit-gear-list').count()) {
    await page.locator('dialog[open] .circuit-gear-toggle').first().click();
    await page.locator('dialog[open] .circuit-gear-apply').click();
  }
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(/^.+(을|를) 내 헬스장 기구에서 뺐습니다$/.test(await text(page, '#pt-toast span')), '이 기구가 없어요 알림이 다릅니다: ' + await text(page, '#pt-toast span'));
  check((await storedGear(page)).length < gearBefore.length, '이 기구가 없어요를 눌렀는데 내 헬스장 기구가 그대로입니다');
  check(await phase(page) === 'circuit-main', '이 기구가 없어요 뒤 본 운동을 벗어났습니다');
  const moveAfter = await text(page, '.focus-name-text');
  check(moveAfter !== moveBefore, '이 기구가 없어요를 눌렀는데 동작이 그대로입니다: ' + moveBefore);
  await shot('6-move-nogear');
  await page.locator('#pt-toast .undo-btn').click();
  check((await storedGear(page)).length === gearBefore.length, '되돌리기로 기구가 돌아오지 않았습니다');
  check((await text(page, '.focus-name-text')) === moveBefore, '되돌리기로 동작이 돌아오지 않았습니다: ' + await text(page, '.focus-name-text'));
  await stopCircuit(page);
}

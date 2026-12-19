// 서킷 길이 — 서킷 카드에서 30분 · 45분 · 60분 · 75분(중급부터)을 고르고(고른 것은 기억한다), 길게 고르면 블록을 더한다.
//   60분: 몸 풀기 → 근력 파트(진짜 세트로 기록 · 무게 고치기 · 방금 세트 어땠는지) → 자리 만들기(준비물) → 본 운동(헬스장은
//   한자리 — 유산소 기계 동작이 없다) → 두 번째 블록(꾸준한 유산소, 기계 화면의 분) → 스트레칭 → 결과(길이 · 블록마다 한 줄).
//   30분: 근력 파트 없이 몸 풀기 → 본 운동 → 스트레칭. 360×640 · 390×844에서 가로로 밀리지 않는다.
//   본 운동 바로 앞(근력 파트가 있으면 그 뒤)에 동작 연습 — "다음 동작"으로 넘기고, 안 누르면 저절로, 건너뛸 수 있다.
//   카드의 본 운동 제목 밑에 속도 한 줄, 본 운동 시작에 속도 자막.
import { check, onboard, openCircuitChoices, pickCircuitFormat, tab } from './lib.mjs';

const DAY = 24 * 3600 * 1000;
const START = Date.parse('2026-11-24T18:00:00+09:00'); // 화요일

async function noSideScroll(page, label) {
  const over = await page.evaluate(() => {
    const doc = document.documentElement;
    const nodes = [doc, document.getElementById('focus'), document.getElementById('screen'), document.querySelector('dialog[open]')];
    return nodes.filter(Boolean).filter((node) => !node.hidden && node.scrollWidth > node.clientWidth + 1)
      .map((node) => (node.id || node.tagName) + ' ' + node.scrollWidth + '>' + node.clientWidth);
  });
  check(over.length === 0, label + ': 가로로 밀립니다 ' + over.join(', '));
}

/** 두 화면 크기에서 가로로 밀리지 않는지 보고 390×844로 돌아온다 */
async function bothSizes(page, label, shot, name) {
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await noSideScroll(page, size.width + '×' + size.height + ' ' + label);
    if (shot && size.width === 360) await shot(name + '-360');
  }
}

const phase = (page) => page.evaluate(() => document.getElementById('focus').dataset.phase);
const said = (page) => page.evaluate(() => window.__said.join(' | '));
const text = async (page, selector) => ((await page.locator(selector).first().textContent()) || '').trim();

/** 오늘 저장된 세트 — 서킷 근력 파트(circuit: true)만 */
async function storedCircuitSets(page) {
  return page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('volume-coach.proto.state'));
    const today = saved.sessions.filter((item) => !item.deleted && item.date === '2026-11-24')[0];
    return today ? today.sets.filter((set) => set.circuit).length : 0;
  });
}

/**
 * "방식 고르기"로 "시간 안에 최대한"을 고른다. 헬스장의 본 운동은 한자리라 유산소 기계 동작이 없다 —
 * 카드의 본 운동 목록(두 번째 블록 목록은 빼고)에 기계 유산소 줄이 있으면 실패로 돌려준다.
 */
async function pickCardioMain(page) {
  await pickCircuitFormat(page, '시간 안에 최대한');
  return page.evaluate(() => {
    const format = document.querySelector('.circuit-format').textContent.trim();
    if (!/^시간 안에 최대한/.test(format)) return null;
    const list = document.querySelector('.circuit-main-label ~ .circuit-moves');
    const machines = list ? [...list.querySelectorAll('.circuit-cardio')].filter((node) => /\d+(m|칼로리)|화면/.test(node.textContent)).length : 0;
    return { format, machines };
  });
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(START) });
  await page.goto(url);
  await onboard(page, { days: 4 });

  // 1) 오늘은 서킷으로 — 카드에 설명 한 줄과 길이 세 칸
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  check((await text(page, '.circuit-card .circuit-explain')).includes('근력 · 유산소 동작을 이어서 하는 운동입니다'), '설명 한 줄이 없습니다');
  check((await text(page, '.circuit-card h3')) !== '' && !(await text(page, '.circuit-card h3')).includes('크로스핏'), '이름에 크로스핏이 들어갔습니다');
  const lengths = page.locator('.circuit-length button');
  await openCircuitChoices(page);
  check(await lengths.count() === 4, '길이 칸이 넷이 아닙니다(중급은 75분까지)');
  check((await lengths.allTextContents()).join(',') === '30분,45분,60분,75분', '길이 칸 글이 다릅니다');

  // 2) 60분 — 근력 파트 · 두 번째 블록이 더해지고, 전체가 55~60분
  await page.locator('.circuit-length button', { hasText: '60분' }).click();
  check(await page.locator('.circuit-length button[aria-pressed="true"]').textContent() === '60분', '60분이 눌리지 않았습니다');
  const total60 = Number((await text(page, '.today-sub')).match(/(\d+)분/)[1]);
  check(total60 >= 55 && total60 <= 60, '60분인데 약 ' + total60 + '분입니다');
  check(await page.locator('.circuit-strength-label').count() === 1, '60분인데 근력 파트가 없습니다');
  check(await page.locator('.circuit-lift').count() >= 2, '근력 파트 동작이 둘보다 적습니다');
  check(await page.locator('.circuit-extra-label').count() === 1, '60분인데 두 번째 블록이 없습니다');
  check(/근력 파트 \d+분/.test(await text(page, '.circuit-flow')), '흐름 줄에 근력 파트가 없습니다');
  // 흐름 줄 — 근력 파트 다음, 본 운동 바로 앞에 동작 연습(60분은 4분쯤)
  const flow60 = await text(page, '.circuit-flow');
  check(/근력 파트 \d+분 → 동작 연습 [2-4]분 → 본 운동 \d+분/.test(flow60), '흐름 줄에 동작 연습이 근력 파트와 본 운동 사이에 없습니다: ' + flow60);
  // 속도 한 줄 — 본 운동 제목 바로 밑
  check(await page.evaluate(() => document.querySelector('.circuit-main-label').nextElementSibling.classList.contains('circuit-pace')), '속도 한 줄이 본 운동 제목 밑에 없습니다');
  check(/^속도(짧으니 처음부터 세게|힘들지만 쉬지 않고|말은 힘들어도)/.test(await text(page, '.circuit-card .circuit-pace')), '속도 한 줄 글이 다릅니다: ' + await text(page, '.circuit-card .circuit-pace'));
  const cardioMain = await pickCardioMain(page);
  check(cardioMain, '시간 안에 최대한이 나오지 않습니다');
  check(cardioMain.machines === 0, '헬스장인데 본 운동에 유산소 기계 동작이 있습니다');
  // 준비물 — 한자리에 모아 둘 것(덤벨 무게 · 매트)
  check(/^준비물: .*매트 — 한곳에 모아 두고 시작하세요$/.test(await text(page, '.circuit-card .circuit-kit')), '준비물 줄이 없습니다: ' + await text(page, '.circuit-card .circuit-kit'));
  const extraMinutes = Number((await text(page, '.circuit-extra-label')).match(/(\d+)분/)[1]);
  const paceCardText = await text(page, '.circuit-card .circuit-pace-text');
  const mainNames = (await page.locator('.circuit-main-label ~ .circuit-moves').first().locator('.circuit-move-name').allTextContents()).map((name) => name.trim());
  await page.evaluate(() => { window.scrollTo(0, 0); const screen = document.getElementById('screen'); if (screen) screen.scrollTop = 0; });
  await shot('1-length-60');
  // 흐름 줄 · 속도 한 줄이 보이게 내려 찍는다
  await page.evaluate(() => document.querySelector('.circuit-flow').scrollIntoView({ block: 'start' }));
  await shot('1b-card-flow-pace');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => document.querySelector('.circuit-flow').scrollIntoView({ block: 'start' }));
  await shot('1b-card-flow-pace-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { window.scrollTo(0, 0); const screen = document.getElementById('screen'); if (screen) screen.scrollTop = 0; });
  await bothSizes(page, '60분 카드');

  // 3) 시작 → 몸 풀기 건너뛰기 → 근력 파트
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  check((await text(page, '.circuit-skip .focus-skip-sub')) === '근력 파트', '몸 풀기 다음이 근력 파트가 아닙니다');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-strength"]');
  await page.clock.runFor(2000);
  check(/근력 파트/.test(await said(page)), '근력 파트 소개 말이 없습니다: ' + await said(page));
  check((await text(page, '.circuit-top-format')) === '근력 파트', '위 줄이 근력 파트가 아닙니다');
  // 무게 × 횟수는 숫자 칸 — 눌러서 바로 친다(− / + 여러 번 누르지 않는다)
  check(await page.locator('#focus .circuit-reps-input').count() === 1, '횟수 숫자 칸이 없습니다');
  check(await page.locator('#focus .pt-num-step').count() === 0, '근력 파트에 − / + 버튼이 남아 있습니다');
  const order = Number((await text(page, '.focus-pos')).match(/\/ (\d+)/)[1]);
  check(order >= 4, '근력 파트 세트가 너무 적습니다: ' + order);
  // 횟수를 쳐서 바꾼다 — 칸을 떠나면 들어간다
  const repsInput = page.locator('#focus .circuit-reps-input');
  const repsBefore = Number(await repsInput.inputValue());
  await repsInput.click();
  await repsInput.fill(String(repsBefore - 1));
  await repsInput.press('Enter');
  await page.waitForFunction((want) => document.querySelector('#focus .circuit-reps-input')?.value === String(want), repsBefore - 1);
  // 무게가 있는 종목이면 무게도 쳐서 — 기구에서 만들 수 있는 무게로 맞춘다
  const kgInput = page.locator('#focus .circuit-kg-input');
  if (await kgInput.count()) {
    const before = Number(await kgInput.inputValue());
    await kgInput.click();
    await kgInput.fill(String(before + 2.3));
    await kgInput.press('Enter');
    await page.waitForFunction((old) => {
      const v = Number(document.querySelector('#focus .circuit-kg-input')?.value);
      return v > old;
    }, before);
  }
  await shot('2-strength');
  await bothSizes(page, '근력 파트', shot, '2-strength');

  // 세트 끝 → 쉬기(남은 초 · 방금 세트 어땠는지) → 시간이 차면 저절로 다음 세트
  await page.locator('.circuit-set-done').click();
  check((await text(page, '#focus .focus-cap')).includes('쉬기'), '세트 끝 뒤 쉬기가 아닙니다');
  check(await storedCircuitSets(page) === 1, '근력 파트 세트가 오늘 기록에 남지 않았습니다');
  await page.locator('.circuit-feel-btn[data-feel="hard"]').click();
  check(await page.locator('.circuit-feel-btn[data-feel="hard"]').getAttribute('aria-pressed') === 'true', '힘들었어요가 눌리지 않았습니다');
  check(/쉬고/.test(await said(page)), '쉬는 시간 안내 말이 없습니다');
  await shot('2b-strength-rest');
  // ‹ 이전 — 근력 파트도 PT · 혼자와 같은 자리. 방금 세트로 돌아가면 쉬기는 지우고 기록은 빠지고, 안내의 되돌리기로 그대로
  const back = page.locator('#focus .circuit-prev');
  check(await back.count() === 1 && /1세트로 돌아가기$/.test(await back.getAttribute('aria-label')), '근력 파트 쉬는 중 "‹ 이전": ' + await back.getAttribute('aria-label').catch(() => '없음'));
  check(await page.locator('#focus .set-chips .set-chip').count() >= 2, '근력 파트에 세트 띠가 없습니다');
  await back.click();
  check(!(await text(page, '#focus .focus-cap')).includes('쉬기') && await storedCircuitSets(page) === 0, '"‹ 이전"이 방금 세트로 돌아가지 않았습니다');
  check((await text(page, '.focus-pos')).startsWith('근력 파트 · 전체 1 /'), '"‹ 이전" 뒤 차례: ' + await text(page, '.focus-pos'));
  check(/1세트를 다시 합니다$/.test(await text(page, '#pt-toast span')), '근력 파트 "‹ 이전" 안내: ' + await text(page, '#pt-toast span'));
  await page.locator('#pt-toast .undo-btn').click();
  check((await text(page, '#focus .focus-cap')).includes('쉬기') && await storedCircuitSets(page) === 1, '되돌리기로 근력 파트 기록 · 쉬기가 돌아오지 않았습니다');
  await page.clock.runFor(61000);
  check(!(await text(page, '#focus .focus-cap')).includes('쉬기'), '1분이 지났는데 아직 쉬는 중입니다');
  // 위 줄은 두 종목을 번갈아 하는 전체 차례("전체 2 / 8") — 큰 배지(이 종목 몇 번째 세트 "1/4")와 다른 숫자라고 밝힌다
  check((await text(page, '.focus-pos')).startsWith('근력 파트 · 전체 2 /'), '다음 세트로 안 넘어갔습니다: ' + await text(page, '.focus-pos'));
  // 나머지 세트 — 세트 끝 · 바로 다음 세트
  for (let set = 2; set <= order; set += 1) {
    if (set === order) check((await text(page, '.focus-next')) === '다음 · 자리 만들기', '마지막 세트 다음이 자리 만들기가 아닙니다: ' + await text(page, '.focus-next'));
    await page.locator('.circuit-set-done').click();
    if (set < order) await page.locator('.circuit-rest-skip').click();
  }
  // 근력 파트 다음은 자리 만들기(준비물 모으기) — "다 모았어요"를 누르면 동작 연습
  await page.waitForSelector('#focus[data-phase="circuit-setup"]');
  check((await text(page, '.circuit-top-format')) === '자리 만들기', '위 줄이 자리 만들기가 아닙니다');
  check(/^준비물: /.test(await text(page, '#focus .circuit-setup-kit')), '자리 만들기에 준비물이 없습니다');
  check((await text(page, '.circuit-setup-done')) === '다 모았어요', '"다 모았어요" 버튼이 없습니다');
  await shot('2b2-setup');
  await page.locator('.circuit-setup-done').click();
  await page.waitForSelector('#focus[data-phase="circuit-practice"]');
  check(await storedCircuitSets(page) === order, '근력 파트 세트 수가 맞지 않습니다: ' + await storedCircuitSets(page));
  const rirHard = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('volume-coach.proto.state'));
    const today = saved.sessions.filter((item) => item.date === '2026-11-24')[0];
    return today.sets.filter((set) => set.circuit)[0].rir;
  });
  check(rirHard === 0, '힘들었어요가 남긴 힘(0)으로 기록되지 않았습니다: ' + rirHard);
  // 근력 파트 세트가 있어도 오늘 화면은 여전히 서킷 날이다
  check(await page.evaluate(() => document.getElementById('focus').hidden) === false, '근력 파트 뒤 서킷 화면이 닫혔습니다');

  // 3b) 동작 연습 — "연습 1 / N" · 큰 그림 · 가벼운 분량 · 자세 한 줄, 쉬는 시계 없이 "다음 동작"
  check((await text(page, '.circuit-top-format')) === '동작 연습', '위 줄이 동작 연습이 아닙니다');
  const practiceCount = Number((await text(page, '.focus-pos')).match(/^연습 1 \/ (\d+)$/)?.[1] || 0);
  check(practiceCount >= 2, '동작 연습 칸이 모자랍니다: ' + await text(page, '.focus-pos'));
  check(/^\d+(회|초)$/.test(await text(page, '#focus .circuit-amount-num')), '연습 분량이 없습니다: ' + await text(page, '#focus .circuit-amount-num'));
  check(/천천히|가벼운 무게로|편하게/.test(await text(page, '#focus .circuit-amount .focus-what-tail')), '가볍게 하라는 말이 없습니다');
  // 오늘 그 동작 그대로 — 무게가 있으면 연습 무게(오늘 무게의 절반쯤, 그 헬스장 무게)까지
  const practiceNames = [];
  let practiceLoads = 0;
  const checkPracticeStep = async () => {
    const name = await text(page, '.focus-name-text');
    practiceNames.push(name);
    check(mainNames.includes(name), '연습 동작이 본 운동 동작이 아닙니다: ' + name + ' / ' + mainNames.join(', '));
    const tail = await text(page, '#focus .circuit-practice-load');
    if (tail.includes('가벼운 무게로')) {
      check(/^\d+(\.\d+)?(kg|lb) · (한쪽씩 · )?가벼운 무게로$/.test(tail), '연습 무게가 없습니다: ' + tail);
      practiceLoads += 1;
    }
  };
  await checkPracticeStep();
  check((await text(page, '#focus .circuit-practice-cue')).length > 5, '자세 한 줄이 없습니다');
  check(await page.locator('#focus .focus-hero > *:not(.focus-badge)').count() >= 1, '동작 그림이 없습니다');
  check((await text(page, '.circuit-practice-next')) === '다음 동작', '"다음 동작" 버튼이 없습니다');
  check(await page.locator('#focus .circuit-clock').count() === 0, '동작 연습에 시계가 떠 있습니다');
  await page.clock.runFor(2000);
  check(/오늘 동작을 가볍게 한 번씩/.test(await said(page)), '동작 연습 소개 말이 없습니다: ' + await said(page));
  await shot('2c-practice');
  await bothSizes(page, '동작 연습', shot, '2c-practice');
  // "다음 동작"을 누르면 다음 칸, 다음 동작 이름을 말한다
  const firstPractice = await text(page, '.focus-name-text');
  await page.locator('.circuit-practice-next').click();
  await checkPracticeStep();
  check((await text(page, '.focus-pos')) === '연습 2 / ' + practiceCount, '"다음 동작"이 넘기지 않습니다: ' + await text(page, '.focus-pos'));
  check((await text(page, '.focus-name-text')) !== firstPractice || practiceCount === 1, '다음 칸이 같은 동작입니다');
  check(/다음/.test(await said(page)), '다음 동작 말이 없습니다');
  // 안 누르면 정한 초 뒤에 저절로 넘어간다
  const autoSeconds = Number(await text(page, '#circuit-badge-num'));
  check(autoSeconds >= 15 && autoSeconds <= 60, '저절로 넘어가는 초가 이상합니다: ' + autoSeconds);
  await page.clock.runFor((autoSeconds + 1) * 1000);
  check(practiceCount === 2 ? await phase(page) === 'circuit-ready' : (await text(page, '.focus-pos')) === '연습 3 / ' + practiceCount,
    '정한 초가 지났는데 넘어가지 않습니다: ' + await text(page, '.focus-pos'));
  // 나머지는 "다음 동작" · 마지막은 "본 운동으로" — 끝나면 본 운동 앞 10초
  for (let guard = 0; guard < 8 && await phase(page) === 'circuit-practice'; guard += 1) {
    await checkPracticeStep();
    await page.locator('.circuit-practice-next').click();
  }
  check(practiceLoads > 0, '무게가 있는 연습 동작에 연습 무게가 한 번도 안 보였습니다: ' + practiceNames.join(', '));
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');

  // 4) 본 운동 — 유산소 기계 동작이 단위와 함께("250m" · "12칼로리"), 기계 화면을 보라는 말
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  // 본 운동 시작 — 속도 자막(카드의 한 줄과 같은 글)이 펼쳐져 보인다
  const paceSub = await text(page, '#focus .circuit-pace-say');
  check(paceSub === paceCardText, '본 운동 시작의 속도 자막이 카드의 속도 한 줄과 다릅니다: ' + paceSub + ' / ' + paceCardText);
  check(/시작|출발/.test(await said(page)), '본 운동 시작 말이 없습니다');
  await shot('3a-main-pace');
  await bothSizes(page, '본 운동 시작 속도 자막', shot, '3a-main-pace');
  // 본 운동은 한자리 — 동작마다 횟수 · 초(기계 화면을 보는 유산소는 없다)
  for (let guard = 0; guard < mainNames.length; guard += 1) {
    check(/^\d+(회|초)$/.test(await text(page, '.circuit-amount-num')), '본 운동 분량이 다릅니다: ' + await text(page, '.circuit-amount-num'));
    check(!/화면의 (거리|칼로리)/.test(await text(page, '#focus .focus-head')), '본 운동에 유산소 기계 동작이 있습니다');
    if (guard < mainNames.length - 1) await page.locator('.circuit-skip').click();
  }
  check(await page.locator('.circuit-round').count() + await page.locator('.circuit-finish').count() === 1, '바퀴 · 끝 버튼이 없습니다');
  await shot('3-main');
  await bothSizes(page, '본 운동', shot, '3-main');

  // 5) 본 운동 끝까지 → 숨 고르기 → 두 번째 블록 → 끝까지 → 스트레칭 건너뛰고 결과
  for (let round = 0; round < 5 && await page.locator('.circuit-round').count(); round += 1) await page.locator('.circuit-round').click();
  const mainMinutes = Number(cardioMain.format.match(/(\d+)분/)[1]);
  await page.clock.fastForward(mainMinutes * 60 * 1000);
  await page.clock.runFor(1000);
  if (await phase(page) === 'circuit-main') {
    // 빨리 끝내기를 바퀴 수대로 끝내지 않았으면 제한 시간에 저절로 — 혹시 남았으면 끝을 누른다
    if (await page.locator('.circuit-finish').count()) await page.locator('.circuit-finish').click();
  }
  await page.waitForSelector('#focus[data-phase="circuit-breath"]');
  await page.locator('.circuit-after-go').click();
  await page.waitForSelector('#focus[data-phase="circuit-extra"]');
  const extraTitle = await text(page, '.circuit-top-format');
  check(/두 번째 짧은 서킷|꾸준한 유산소/.test(extraTitle), '두 번째 블록 이름이 다릅니다: ' + extraTitle);
  // 두 번째 짧은 서킷의 근력 · 맨몸 동작은 구간 안 개수("9개" · 덧붙임 "40초 안에"), 유산소 · 버티는 동작은 시간
  check(/\d+(초 동안|분|개)$/.test(await text(page, '.circuit-amount-num')), '두 번째 블록 분량이 없습니다: ' + await text(page, '.circuit-amount-num'));
  if (/개$/.test(await text(page, '.circuit-amount-num'))) check(/^\d+초 안에/.test(await text(page, '#focus .circuit-amount .focus-what-tail')), '두 번째 블록 개수 옆에 "N초 안에"가 없습니다');
  if (extraTitle === '꾸준한 유산소') check(/유산소/.test(await said(page)), '유산소 소개 말이 없습니다');
  await shot('4-extra');
  await page.clock.fastForward(extraMinutes * 60 * 1000);
  await page.clock.runFor(1000);
  await page.waitForSelector('#focus[data-phase="circuit-cool"]');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('dialog[open] .circuit-result-score');

  // 6) 결과 — 길이 · 블록마다 한 줄(근력 파트 동작마다 · 본 운동 · 두 번째 끝까지)
  check((await text(page, 'dialog[open] .summary-hero-meta')).includes('60분 서킷'), '결과에 길이가 없습니다');
  const blocks = await page.locator('dialog[open] .circuit-block-label').allTextContents();
  check(blocks.filter((label) => label === '근력 파트').length >= 2, '결과에 근력 파트 동작 줄이 없습니다: ' + blocks.join(','));
  check(blocks.includes('본 운동') && blocks.includes(extraTitle), '결과에 본 운동 · 두 번째 블록 줄이 없습니다: ' + blocks.join(','));
  // 동작 연습은 근력 파트와 본 운동 사이 — 했는지만(끝까지)
  check(blocks.indexOf('동작 연습') > blocks.lastIndexOf('근력 파트') && blocks.indexOf('동작 연습') < blocks.indexOf('본 운동'), '결과의 동작 연습 줄 자리가 다릅니다: ' + blocks.join(','));
  const blockTexts = await page.locator('dialog[open] .circuit-block-text').allTextContents();
  check(/^\d분 · 끝까지$/.test(blockTexts[blocks.indexOf('동작 연습')]), '동작 연습을 끝까지 했다고 안 나옵니다: ' + blockTexts.join(' / '));
  check(blockTexts.some((line) => /× [\d · ]+회$/.test(line)), '근력 파트 세트 줄이 없습니다: ' + blockTexts.join(' / '));
  check(blockTexts[blockTexts.length - 1].includes('끝까지'), '두 번째 블록을 끝까지 했다고 안 나옵니다');
  await shot('5-result-60');
  await bothSizes(page, '60분 결과', shot, '5-result-60');
  await page.locator('dialog[open] .circuit-result-close').click();

  // 7) 기록 — 최근 운동에 "60분", 그날을 열면 블록 줄
  await tab(page, '기록');
  await page.locator('.history-circuit').first().waitFor();
  check((await text(page, '.history-circuit .history-meta')).startsWith('60분 · '), '최근 운동에 길이가 없습니다: ' + await text(page, '.history-circuit .history-meta'));
  check((await text(page, '.history-circuit .history-what')).includes('서킷'), '근력 파트 세트가 있다고 서킷 딱지가 빠졌습니다');
  await page.locator('.history-circuit').first().click();
  await page.locator('dialog[open] .history-circuit-day .circuit-blocks').waitFor();
  check((await page.locator('dialog[open] .history-circuit-day .circuit-block-label').allTextContents()).includes('근력 파트'), '기록에 근력 파트 줄이 없습니다');
  await page.locator('dialog[open] .modal-close').click();

  // 8) 다음 날 — 30분: 근력 파트 없이, 전체 25~30분. 고른 길이는 다시 열어도 그대로
  await page.clock.setSystemTime(new Date(START + DAY));
  await page.reload();
  await tab(page, '오늘');
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await openCircuitChoices(page);
  await page.locator('.circuit-length button', { hasText: '30분' }).click();
  check(await page.locator('.circuit-strength-label').count() === 0, '30분인데 근력 파트가 있습니다');
  check(!(await text(page, '.circuit-flow')).includes('근력 파트'), '30분 흐름에 근력 파트가 있습니다');
  check(/^몸 풀기 \d+분 → 동작 연습 [12]분 → 본 운동 \d+분/.test(await text(page, '.circuit-flow')), '30분 흐름에 동작 연습(2분쯤)이 없습니다: ' + await text(page, '.circuit-flow'));
  const total30 = Number((await text(page, '.today-sub')).match(/(\d+)분/)[1]);
  check(total30 >= 25 && total30 <= 30, '30분인데 약 ' + total30 + '분입니다');
  await page.reload();
  await page.locator('.circuit-card').waitFor();
  check((await text(page, '.circuit-choices-now')).startsWith('30분 · '), '고른 길이가 한 줄에 없습니다: ' + await text(page, '.circuit-choices-now'));
  await openCircuitChoices(page);
  check(await page.locator('.circuit-length button[aria-pressed="true"]').textContent() === '30분', '고른 길이를 기억하지 못합니다');
  await shot('6-length-30');
  await bothSizes(page, '30분 카드', shot, '6-length-30');
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  check((await text(page, '.circuit-skip .focus-skip-sub')) === '자리 만들기', '30분인데 몸 풀기 다음이 자리 만들기가 아닙니다');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-setup"]');
  await page.locator('.circuit-setup-done').click();
  await page.waitForSelector('#focus[data-phase="circuit-practice"]');
  // ⋯에도 연습 건너뛰기가 있다
  await page.locator('.circuit-menu').click();
  check(await page.locator('dialog[open] .circuit-menu-practice-skip').count() === 1, '⋯에 연습 건너뛰기가 없습니다');
  await page.locator('dialog[open] .modal-close').click();
  // 건너뛰기 — 본 운동 앞 10초로, 결과에는 "건너뜀"
  check((await text(page, '.circuit-practice-skip .focus-skip-sub')) === '본 운동', '연습 건너뛰기가 본 운동으로 가지 않습니다');
  await page.locator('.circuit-practice-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  check(await page.locator('#focus .circuit-pace-say').count() === 1, '30분 본 운동 시작에 속도 자막이 없습니다');
  await page.locator('.circuit-menu').click();
  await page.locator('dialog[open] .circuit-menu-stop').click();
  await page.locator('dialog[open] .circuit-stop').click();
  await page.waitForSelector('dialog[open] .circuit-result-score');
  const skippedLines = await page.locator('dialog[open] .circuit-block-row').allTextContents();
  check(skippedLines.some((line) => /^동작 연습\d분 · 건너뜀$/.test(line)), '건너뛴 동작 연습이 결과에 "건너뜀"으로 남지 않았습니다: ' + skippedLines.join(' / '));
}

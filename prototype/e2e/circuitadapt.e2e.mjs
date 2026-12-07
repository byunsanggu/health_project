// 서킷 — 사람마다 강도 · 빡세게 · 75분 · 한자리.
//   중급: 카드에 길이 넷(75분까지)과 강도 기본 · 빡세게. 75분을 고르면 흐름 줄에 두 번째 블록 · 몸통 마무리.
//   빡세게를 처음 고르면 설명 한 장(한 번만), 흐름 줄에 전력 마무리, 준비 5초. 준비물 줄 → 자리 만들기("다 모았어요") →
//   본 운동 중 동작 옆 바꾸기 버튼은 없고 ⋯에 "다른 동작으로 바꾸기" 하나(같은 자리의 다른 동작, 그 자리에서),
//   기구를 쓰는 동작이면 "이 기구가 없어요"도. 끝나면 결과에 빡세게 딱지와 "오늘 강도는 어땠나요?" —
//   쉬웠어요를 고르면 다음 날 카드에 "조금 더 세게" 한 줄(강도 되돌리기로 지운다). 기록에 빡세게.
//   초보: 75분 칸이 없고, 빡세게는 흐리게 + 까닭 한 줄. 360×640 · 390×844에서 가로로 밀리지 않는다.
import { check, freshStorage, onboard, openCircuitChoices, pickCircuitFormat, tab } from './lib.mjs';

const DAY = 24 * 3600 * 1000;
const START = Date.parse('2026-11-24T18:00:00+09:00'); // 화요일

const text = async (page, selector) => ((await page.locator(selector).first().textContent()) || '').trim();
const phase = (page) => page.evaluate(() => document.getElementById('focus').dataset.phase);
const said = (page) => page.evaluate(() => window.__said.join(' | '));

async function noSideScroll(page, label) {
  const over = await page.evaluate(() => {
    const doc = document.documentElement;
    const nodes = [doc, document.getElementById('focus'), document.getElementById('screen'), document.querySelector('dialog[open]')];
    return nodes.filter(Boolean).filter((node) => !node.hidden && node.scrollWidth > node.clientWidth + 1)
      .map((node) => (node.id || node.tagName) + ' ' + node.scrollWidth + '>' + node.clientWidth);
  });
  check(over.length === 0, label + ': 가로로 밀립니다 ' + over.join(', '));
}

/** 두 화면 크기에서 가로로 밀리지 않는지 보고(360은 찍고) 390×844로 돌아온다 */
async function bothSizes(page, label, shot, name, scrollTo) {
  for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    if (scrollTo) await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), scrollTo);
    await noSideScroll(page, size.width + '×' + size.height + ' ' + label);
    if (shot) await shot(name + '-' + size.width);
  }
}

async function pickFormat(page, prefix) {
  const now = await pickCircuitFormat(page, prefix);
  if (!now.startsWith(prefix)) throw new Error(prefix + ' 방식이 나오지 않습니다: ' + now);
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(START) });
  await page.goto(url);
  await onboard(page, { days: 4 });

  // 1) 중급 — 길이 넷(75분까지) · 강도 기본 · 빡세게(고를 수 있다)
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  // 길이 · 강도는 처음엔 한 줄 — "45분 · 강도 기본 · 바꾸기 ›", 누르면 원래 버튼
  check(await page.locator('.circuit-length, .circuit-mode').count() === 0, '길이 · 강도 버튼이 처음부터 펼쳐져 있습니다');
  check(/^\d+분 · 강도 기본$/.test(await text(page, '.circuit-choices-now')) && (await text(page, '.circuit-choices-go')) === '바꾸기 ›',
    '길이 · 강도 한 줄: ' + await text(page, '.circuit-choices-toggle'));
  await page.evaluate(() => document.querySelector('.circuit-choices').scrollIntoView({ block: 'start' }));
  await bothSizes(page, '길이 · 강도 한 줄', shot, '0-card-choices-closed', '.circuit-choices');
  await openCircuitChoices(page);
  check((await page.locator('.circuit-length button').allTextContents()).join(',') === '30분,45분,60분,75분', '중급인데 75분이 없습니다');
  check((await page.locator('.circuit-mode button').allTextContents()).join(',') === '강도 기본,빡세게', '강도 칸이 다릅니다');
  check(await page.locator('.circuit-mode button', { hasText: '빡세게' }).isEnabled(), '중급인데 빡세게를 못 고릅니다');
  check(await page.locator('.circuit-mode-why').count() === 0, '중급인데 못 고르는 까닭이 떠 있습니다');

  // 2) 75분 — 흐름 줄: 근력 파트 → 동작 연습 → 본 운동 20분 이하 → 두 번째 블록 → 몸통 마무리 → 스트레칭, 전체 70~75분
  await page.locator('.circuit-length button', { hasText: '75분' }).click();
  check(await text(page, '.circuit-length button[aria-pressed="true"]') === '75분', '75분이 눌리지 않았습니다');
  check((await text(page, '.circuit-choices-now')) === '75분 · 강도 기본', '고른 길이가 한 줄에 없습니다: ' + await text(page, '.circuit-choices-now'));
  const flow75 = await text(page, '.circuit-flow');
  check(/근력 파트 \d+분 → 동작 연습 [2-4]분 → 본 운동 (1\d|20)분 → (꾸준한 유산소|두 번째 짧은 서킷) \d+분 → 몸통 마무리 \d분 → 스트레칭 \d분$/.test(flow75), '75분 흐름 줄이 다릅니다: ' + flow75);
  const total75 = Number((await text(page, '.today-sub')).match(/(\d+)분/)[1]);
  check(total75 >= 70 && total75 <= 75, '75분인데 약 ' + total75 + '분입니다');
  // 준비물 — 한자리에 모아 둘 것
  check(/^준비물: 덤벨 (한|두) 쌍(\([\d.]+kg( · [\d.]+kg)?\))?.* · 매트 — 한곳에 모아 두고 시작하세요$/.test(await text(page, '.circuit-kit')), '준비물 줄이 다릅니다: ' + await text(page, '.circuit-kit'));
  await page.evaluate(() => document.querySelector('.circuit-choices').scrollIntoView({ block: 'start' }));
  await shot('1-card-75-mode');
  await bothSizes(page, '75분 카드', shot, '1-card-75-mode', '.circuit-choices');

  // 3) 빡세게 — 처음 고를 때 설명 한 장
  await pickFormat(page, '시간 안에 최대한');
  await page.locator('.circuit-mode button', { hasText: '빡세게' }).click();
  await page.locator('dialog[open] .circuit-hard-sheet').waitFor();
  const sheet = (await page.locator('dialog[open] .circuit-hard-sheet li').allTextContents()).map((line) => line.trim());
  check(sheet.join(' ') === '숨이 끝까지 차는 운동입니다. 자세가 무너지면 바로 쉽게로 바꾸세요. 물을 챙기세요. 어지럽거나 소변 색이 아주 진하면 멈추고 쉬세요.',
    '빡세게 설명이 다릅니다: ' + sheet.join(' / '));
  await shot('2-hard-sheet');
  await bothSizes(page, '빡세게 설명', shot, '2-hard-sheet');
  await page.locator('dialog[open] .circuit-hard-ok').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(await text(page, '.circuit-mode button[aria-pressed="true"]') === '빡세게', '빡세게가 눌리지 않았습니다');
  const flowHard = await text(page, '.circuit-flow');
  check(/본 운동 \d+분 → 전력 마무리 [4-6]분 → /.test(flowHard), '빡세게 흐름 줄에 전력 마무리가 없습니다: ' + flowHard);
  check(await page.locator('.circuit-finisher-label').count() === 1, '카드에 전력 마무리 목록이 없습니다');
  check(await text(page, '.circuit-card .circuit-pace-text') === '숨이 차도 멈추지 않을 만큼 세게', '빡세게 속도 한 줄이 다릅니다: ' + await text(page, '.circuit-card .circuit-pace-text'));
  // 기본으로 바꿨다 다시 빡세게 — 설명은 한 번만
  await page.locator('.circuit-mode button', { hasText: '강도 기본' }).click();
  check(!/전력 마무리/.test(await text(page, '.circuit-flow')), '기본인데 전력 마무리가 있습니다');
  await page.locator('.circuit-mode button', { hasText: '빡세게' }).click();
  check(await page.locator('dialog[open]').count() === 0, '빡세게 설명이 두 번 떴습니다');
  check(await text(page, '.circuit-mode button[aria-pressed="true"]') === '빡세게', '다시 고른 빡세게가 눌리지 않았습니다');
  await page.reload();
  await page.locator('.circuit-card').waitFor();
  // 다시 열면 한 줄로 접혀 있고, 한 줄에 고른 강도
  check(/^\d+분 · 빡세게$/.test(await text(page, '.circuit-choices-now')), '고른 강도가 한 줄에 없습니다: ' + await text(page, '.circuit-choices-now'));
  await openCircuitChoices(page);
  check(await text(page, '.circuit-mode button[aria-pressed="true"]') === '빡세게', '고른 강도를 기억하지 못합니다');

  // 4) 시작 → 몸 풀기 · 근력 파트 건너뛰기 → 자리 만들기(준비물 · 다 모았어요) → 동작 연습 건너뛰기 → 준비 5초
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-strength"]');
  check((await text(page, '.circuit-skip .focus-skip-sub')) === '자리 만들기', '근력 파트 다음이 자리 만들기가 아닙니다');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-setup"]');
  check(/^준비물: /.test(await text(page, '#focus .circuit-setup-kit')), '자리 만들기에 준비물이 없습니다');
  const setupSeconds = Number(await text(page, '#circuit-badge-num'));
  check(setupSeconds >= 30 && setupSeconds <= 60, '자리 만들기 초가 30~60초가 아닙니다: ' + setupSeconds);
  // 큰 그림은 모을 기구(덤벨 · 벤치 …) + 매트, 준비물 줄은 한 번만
  check(await page.locator('#focus .circuit-kit-pic .circuit-kit-tile').count() >= 2, '자리 만들기 그림에 모을 기구가 없습니다');
  check((await page.locator('#focus-say').textContent()).trim() === '', '준비물 줄이 자막으로 한 번 더 나옵니다');
  await shot('3-setup');
  await bothSizes(page, '자리 만들기', null, '');
  await page.locator('.circuit-setup-done').click();
  await page.waitForSelector('#focus[data-phase="circuit-practice"]');
  await page.locator('.circuit-practice-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');
  check(Number(await text(page, '#circuit-badge-num')) <= 5, '빡세게인데 준비가 5초보다 깁니다: ' + await text(page, '#circuit-badge-num'));
  await page.clock.runFor(6000);
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  check(/숨이 차도 멈추지 않을 만큼 세게/.test(await said(page)), '빡세게 속도 말이 없습니다: ' + await said(page));

  // 5) 동작 옆 바꾸기 버튼은 없다 — ⋯에 "다른 동작으로 바꾸기" 하나(아프거나 맞지 않을 때), "기구가 차 있어요"는 없다
  check(await page.locator('.circuit-swap-move').count() === 0, '동작 옆에 바꾸기 버튼이 남아 있습니다');
  const before = await text(page, '.focus-name-text');
  await page.locator('.circuit-menu').click();
  await page.locator('dialog[open] .circuit-menu-swap').waitFor();
  check(await page.locator('dialog[open] .circuit-menu-swap').count() === 1, '⋯에 다른 동작으로 바꾸기가 하나가 아닙니다');
  check((await text(page, 'dialog[open] .circuit-menu-swap .name')) === '다른 동작으로 바꾸기', '⋯ 바꾸기 이름이 다릅니다: ' + await text(page, 'dialog[open] .circuit-menu-swap .name'));
  check(/^아프거나 맞지 않을 때 — .+ 이 자리에서 바꿉니다$/.test(await text(page, 'dialog[open] .circuit-menu-swap .plan-sets')), '⋯ 바꾸기 설명이 다릅니다: ' + await text(page, 'dialog[open] .circuit-menu-swap .plan-sets'));
  check(await page.locator('dialog[open] .menu-row', { hasText: '기구가 차 있어요' }).count() === 0, '⋯에 "기구가 차 있어요"가 남아 있습니다');
  await shot('4a-menu-swap');
  await page.locator('dialog[open] .circuit-menu-swap').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const after = await text(page, '.focus-name-text');
  check(after !== before, '다른 동작으로 바꾸기를 눌렀는데 동작이 그대로입니다: ' + before);
  check((await said(page)).includes(after), '바꾼 동작을 말하지 않았습니다: ' + after);
  check(await page.locator('.circuit-swap-move').count() === 0, '바꾼 뒤에 동작 옆 버튼이 생겼습니다');
  await shot('4-swap');
  await bothSizes(page, '본 운동', null, '');

  // 기구를 쓰는 동작이면 ⋯에 "이 기구가 없어요" — 맨몸 동작이면 없다. 덤벨 · 케틀벨 동작이 나올 때까지 "다음 동작 ›"
  let gearMenu = 0;
  for (let guard = 0; guard < 6 && !gearMenu; guard += 1) {
    await page.locator('.circuit-menu').click();
    await page.locator('dialog[open] .circuit-menu-stop').waitFor();
    gearMenu = await page.locator('dialog[open] .circuit-menu-nogear').count();
    if (gearMenu) break;
    await page.locator('dialog[open] .modal-close').click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await page.locator('.circuit-skip').click();
  }
  check(gearMenu === 1, '덤벨 · 케틀벨 동작인데 ⋯에 "이 기구가 없어요"가 없습니다');
  check(/ — 내 헬스장 기구에서 빼고 이 자리에서 바꿉니다$/.test(await text(page, 'dialog[open] .circuit-menu-nogear .plan-sets')), '이 기구가 없어요 설명이 다릅니다');
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // 6) 본 운동 끝 → 전력 마무리(소개 말) → 건너뛰기로 나머지 블록 → 스트레칭 건너뛰고 결과
  const minutes = Number((await text(page, '.circuit-top-format')).match(/(\d+)분/)[1]);
  await page.clock.fastForward(minutes * 60 * 1000);
  await page.clock.runFor(1000);
  await page.waitForSelector('#focus[data-phase="circuit-breath"]');
  check((await text(page, '.circuit-after-go')) === '전력 마무리 시작', '본 운동 다음이 전력 마무리가 아닙니다: ' + await text(page, '.circuit-after-go'));
  await page.locator('.circuit-after-go').click();
  await page.waitForSelector('#focus[data-phase="circuit-extra"]');
  check((await text(page, '.circuit-top-format')) === '전력 마무리', '위 줄이 전력 마무리가 아닙니다');
  check(/전력 마무리/.test(await said(page)), '전력 마무리 소개 말이 없습니다');
  for (let guard = 0; guard < 4 && await phase(page) === 'circuit-extra'; guard += 1) await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-cool"]');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('dialog[open] .circuit-result-score');

  // 7) 결과 — 빡세게 딱지 · "오늘 강도는 어땠나요?" 네 칸(한 번 고르면 눌려 있다), 고른 것은 이 폰 기록에
  check((await text(page, 'dialog[open] .circuit-hard-tag')) === '빡세게', '결과에 빡세게 딱지가 없습니다');
  check((await text(page, 'dialog[open] .circuit-intensity-q')) === '오늘 강도는 어땠나요?', '강도 질문이 없습니다');
  check((await page.locator('dialog[open] .circuit-intensity-btn').allTextContents()).join(',') === '쉬웠어요,적당했어요,힘들었어요,너무 힘들었어요', '강도 칸이 다릅니다');
  const blocks = await page.locator('dialog[open] .circuit-block-label').allTextContents();
  check(blocks.includes('전력 마무리') && blocks.includes('몸통 마무리'), '결과에 전력 마무리 · 몸통 마무리 줄이 없습니다: ' + blocks.join(','));
  await page.evaluate(() => document.querySelector('dialog[open] .circuit-intensity-ask').scrollIntoView({ block: 'center' }));
  await shot('5-result-intensity');
  await bothSizes(page, '결과', shot, '5-result-intensity', 'dialog[open] .circuit-intensity-ask');
  await page.locator('dialog[open] .circuit-intensity-btn[data-intensity="easy"]').click();
  await page.locator('dialog[open] .circuit-intensity-btn[data-intensity="easy"][aria-pressed="true"]').waitFor();
  const stored = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('volume-coach.proto.state'));
    const today = saved.sessions.filter((item) => item.date === '2026-11-24')[0];
    return today && today.circuit ? { intensity: today.circuit[0].intensity, mode: today.circuit[0].mode } : null;
  });
  check(stored && stored.intensity === 'easy' && stored.mode === 'hard', '고른 강도 · 빡세게가 기록에 없습니다: ' + JSON.stringify(stored));
  await page.locator('dialog[open] .circuit-result-close').click();

  // 8) 기록 — 그날 줄에 빡세게
  await tab(page, '기록');
  await page.locator('.history-circuit').first().waitFor();
  check((await text(page, '.history-circuit .history-meta')).includes('빡세게'), '기록에 빡세게가 없습니다: ' + await text(page, '.history-circuit .history-meta'));

  // 9) 다음 날 — 카드에 "지난번 쉬웠다고 하셔서 오늘은 조금 더 세게 짰습니다", 강도 자세히 › 되돌리기
  await page.clock.setSystemTime(new Date(START + DAY));
  await page.reload();
  await tab(page, '오늘');
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  check((await text(page, '.circuit-intensity-line')) === '지난번 쉬웠다고 하셔서 오늘은 조금 더 세게 짰습니다', '조금 더 세게 한 줄이 없습니다: ' + await text(page, '.circuit-intensity-line'));
  await page.locator('.circuit-intensity-more > summary').click();
  await page.evaluate(() => document.querySelector('.circuit-choices').scrollIntoView({ block: 'start' }));
  await shot('6-next-day-harder');
  await page.locator('.circuit-intensity-reset').click();
  check(await page.locator('.circuit-intensity-line').count() === 0, '강도 되돌리기 뒤에도 한 줄이 남았습니다');
  check(await page.locator('.circuit-intensity-more').count() === 0, '강도 되돌리기 뒤에도 자세히가 남았습니다');

  // 빨리 끝내기의 시작과 끝 — 유산소 기계는 바퀴 안이 아니라 처음과 끝에 한 번씩(이틀에 한 번쯤 — 날짜 해시가 짝수인 날)
  await page.clock.setSystemTime(new Date(START + 2 * DAY));
  await page.reload();
  await tab(page, '오늘');
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await pickFormat(page, '빨리 끝내기');
  check(await page.locator('.circuit-bookend').count() === 1, '빨리 끝내기의 시작과 끝이 한 번도 안 나옵니다');
  check((await text(page, '.circuit-bookend-label')) === '시작과 끝에 한 번씩', '시작과 끝 제목이 다릅니다');
  const bookendName = await text(page, '.circuit-bookend .circuit-move-name');
  check(/^\d+(m|칼로리|초)/.test(await text(page, '.circuit-bookend .circuit-move-amount')), '시작과 끝 분량이 다릅니다: ' + await text(page, '.circuit-bookend .circuit-move-amount'));
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  for (let guard = 0; guard < 4 && await phase(page) !== 'circuit-ready'; guard += 1) {
    const now = await phase(page);
    if (now === 'circuit-strength') await page.locator('.circuit-skip').click();
    else if (now === 'circuit-setup') await page.locator('.circuit-setup-done').click();
    else if (now === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  }
  check((await text(page, '.focus-next')).startsWith('첫 동작 · ' + bookendName), '첫 동작이 시작의 유산소가 아닙니다: ' + await text(page, '.focus-next'));
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  check((await text(page, '.focus-pos')) === '시작 · 한 번' && (await text(page, '.focus-name-text')) === bookendName, '본 운동이 시작의 유산소로 시작하지 않습니다');
  check((await text(page, '.circuit-skip .focus-skip-sub')) === '바퀴 시작', '시작 다음이 바퀴 시작이 아닙니다');
  await page.locator('.circuit-skip').click();
  check(/^1 \/ \d$/.test(await text(page, '.focus-pos')), '바퀴 첫 동작으로 넘어가지 않았습니다: ' + await text(page, '.focus-pos'));
  await page.locator('.circuit-menu').click();
  await page.locator('dialog[open] .circuit-menu-stop').click();
  await page.locator('dialog[open] .circuit-stop').click();
  await page.waitForSelector('dialog[open] .circuit-result-score');
  await page.locator('dialog[open] .circuit-result-close').click();

  // 10) 초보 — 75분 칸이 없고 빡세게는 흐리게 + 까닭 한 줄
  await freshStorage(page, url);
  await page.goto(url);
  await onboard(page, { days: 3, level: '초보' });
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  check(/^\d+분 · 강도 기본$/.test(await text(page, '.circuit-choices-now')), '초보 길이 · 강도 한 줄: ' + await text(page, '.circuit-choices-now'));
  await openCircuitChoices(page);
  check((await page.locator('.circuit-length button').allTextContents()).join(',') === '30분,45분,60분', '초보에게 75분이 보입니다');
  check(!(await page.locator('.circuit-mode button', { hasText: '빡세게' }).isEnabled()), '초보인데 빡세게를 고를 수 있습니다');
  check((await text(page, '.circuit-mode-why')) === '서킷을 6번 마치면 고를 수 있습니다 (지금 0번)', '못 고르는 까닭이 다릅니다: ' + await text(page, '.circuit-mode-why'));
  await page.evaluate(() => document.querySelector('.circuit-choices').scrollIntoView({ block: 'start' }));
  await shot('7-beginner-locked');
  await bothSizes(page, '초보 카드', shot, '7-beginner-locked', '.circuit-choices');
}

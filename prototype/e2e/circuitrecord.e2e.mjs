// 서킷 방식 고르기 · 기록 · 같은 서킷 다시 하기 · 풀업
//   "이거 20분 동안 계속될 때까지 횟수 하는 거지? 기록 측정도 있으면 좋을 것 같긴 해. 최대한 빨리 끝내려는 것도 방법이고."
//   1) 카드의 "방식 고르기" — 줄마다 오늘 숫자로 무엇을 하고 무엇이 남는지, 지금 것에 표시. 고르면 그 방식으로 다시 짜고 다시 켜도 그대로.
//   2) 시간 안에 최대한 결과 — 숫자가 크게("2바퀴"). 기록 탭에 서킷 기록 한 곳(최근 기록), 줄을 누르면 결과.
//   3) 다음 날 — 결과의 "같은 서킷 다시 하기" → 오늘 카드가 같은 본 운동(다시 도전) → 끝나면 "지난번보다 1바퀴 더".
//   4) 초보 — 빨리 끝내기 · 처음 2주의 시간 안에 최대한은 흐린 줄(까닭 한 줄).
//   5) 풀업 — 최근 풀업 6개 기록 + 풀업 바면 서킷 당기기 자리에 풀업이 들어오고 준비물 · 없는 기구 목록에 풀업 바.
//   360×640 · 390×844에서 가로로 밀리지 않는다.
import { check, freshStorage, onboard, pickCircuitFormat, tab } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const DAY = 24 * 3600 * 1000;
const START = Date.parse('2026-11-24T18:00:00+09:00'); // 화요일

const text = async (page, selector) => ((await page.locator(selector).first().textContent()) || '').trim();
const phase = (page) => page.evaluate(() => document.getElementById('focus').dataset.phase);

async function both(page, shot, name, scrollTo) {
  const place = async () => {
    if (typeof scrollTo === 'function') await page.evaluate(scrollTo);
    else if (scrollTo) await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'center' }), scrollTo);
  };
  await place();
  await shot(name + '-390');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(150);
  await place();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!wide, name + ': 360px에서 옆으로 스크롤됩니다');
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
}

/** 서킷 시작 → 몸 풀기 · 근력 파트 · 자리 만들기 · 동작 연습 건너뛰기 → 본 운동 */
async function toMain(page) {
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  for (let guard = 0; guard < 5 && await phase(page) !== 'circuit-ready'; guard += 1) {
    await page.waitForSelector('#focus[data-phase="circuit-ready"], #focus[data-phase="circuit-strength"], #focus[data-phase="circuit-setup"], #focus[data-phase="circuit-practice"]');
    const now = await phase(page);
    if (now === 'circuit-strength') await page.locator('.circuit-skip').click();
    else if (now === 'circuit-setup') await page.locator('.circuit-setup-done').click();
    else if (now === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  }
  await page.waitForSelector('#focus[data-phase="circuit-ready"]');
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
}

/** 시간 안에 최대한 — 바퀴를 rounds번 누르고 시간을 끝까지, 숨 고르기에서 나머지를 건너뛰어 결과 */
async function amrapRun(page, rounds, minutes) {
  await toMain(page);
  for (let at = 0; at < rounds; at += 1) await page.locator('.circuit-round').click();
  await page.clock.fastForward(minutes * 60 * 1000);
  await page.clock.runFor(1000);
  await page.waitForSelector('#focus[data-phase="circuit-breath"]');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('dialog[open] .circuit-result-score');
}

/** 방식 고르기 시트의 줄 — [이름, 한 줄, 지금인가, 흐린가] */
async function sheetRows(page) {
  return page.locator('dialog[open] .circuit-pick-row').evaluateAll((nodes) => nodes.map((node) => ({
    name: (node.querySelector('.name')?.childNodes[0]?.textContent || '').trim(),
    line: (node.querySelector('.circuit-pick-line, .circuit-pick-why')?.textContent || '').trim(),
    current: node.getAttribute('aria-current') === 'true',
    off: node.classList.contains('circuit-pick-off'),
  })));
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(START) });
  await page.goto(url);
  await onboard(page, { days: 4 });

  /* ── 1) 방식 고르기(중급) ───────────────────────── */
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  check(await page.locator('.circuit-turn').count() === 0, '"다른 방식으로 바꾸기"가 남았습니다');
  const link = page.locator('.circuit-card .circuit-pick-open');
  check(await link.count() === 1 && (await link.textContent()).trim().startsWith('방식 고르기'), '카드에 "방식 고르기"가 없습니다');
  const formatBefore = await text(page, '.circuit-format');
  await link.click();
  await page.locator('dialog[open] .circuit-pick-list').waitFor();
  const rows = await sheetRows(page);
  check(rows.map((row) => row.name).join('|') === '하고 쉬기|시간 안에 최대한|빨리 끝내기|1분마다|한 바퀴마다 늘리기|긴 목록 한 번에', '방식 줄: ' + rows.map((row) => row.name).join('|'));
  check(rows.filter((row) => row.current).length === 1, '지금 방식 표시가 하나가 아닙니다');
  check(formatBefore.startsWith(rows.find((row) => row.current).name), '지금 표시가 카드 방식과 다릅니다: ' + formatBefore);
  check(!rows.some((row) => row.off), '중급인데 흐린 줄이 있습니다');
  const line = (name) => rows.find((row) => row.name === name).line;
  check(/^\d+초 안에 정한 개수 · 남는 시간은 쉬기 · \d+분$/.test(line('하고 쉬기')), '하고 쉬기 줄: ' + line('하고 쉬기'));
  check(/^\d+분 동안 바퀴를 최대한 많이 · 몇 바퀴 했는지 남깁니다$/.test(line('시간 안에 최대한')), '시간 안에 최대한 줄: ' + line('시간 안에 최대한'));
  check(/^\d+바퀴를 최대한 빨리 · 걸린 시간을 남깁니다 · 제한 \d+분$/.test(line('빨리 끝내기')), '빨리 끝내기 줄: ' + line('빨리 끝내기'));
  check(/^매 분 시작에 정한 개수 · 남는 시간은 쉬기 · \d+분$/.test(line('1분마다')), '1분마다 줄: ' + line('1분마다'));
  await both(page, shot, '1-format-sheet');
  await page.locator('dialog[open] .modal-close').first().click();
  const picked = await pickCircuitFormat(page, '시간 안에 최대한');
  check(picked.startsWith('시간 안에 최대한'), '고른 방식으로 다시 짜지 않았습니다: ' + picked);
  check((await text(page, '.circuit-pick-now')).includes('시간 안에 최대한'), '링크 옆 지금 방식이 바뀌지 않았습니다');
  // 다시 켜도 오늘은 그대로
  await page.reload();
  await page.locator('.circuit-card').waitFor();
  check((await text(page, '.circuit-format')).startsWith('시간 안에 최대한'), '다시 켜니 방식이 돌아갔습니다: ' + await text(page, '.circuit-format'));
  const minutes = Number((await text(page, '.circuit-format')).match(/(\d+)분/)[1]);
  const mainNames = (await page.locator('.circuit-main-label ~ .circuit-moves').first().locator('.circuit-move-name').allTextContents()).map((name) => name.trim());

  /* ── 2) 시간 안에 최대한 결과 — 숫자가 크게 ─────────────── */
  await amrapRun(page, 2, minutes);
  check((await text(page, 'dialog[open] .circuit-result-big .circuit-result-score')) === '2바퀴', '큰 숫자: ' + await text(page, 'dialog[open] .circuit-result-score'));
  check((await text(page, 'dialog[open] .circuit-result-what')) === `시간 안에 최대한 ${minutes}분 · 바퀴 수`, '무엇으로 쟀는지 줄: ' + await text(page, 'dialog[open] .circuit-result-what'));
  check(await page.locator('dialog[open] .circuit-delta').count() === 0, '처음인데 지난번과 견준 줄이 있습니다');
  // 오늘 기록 — 다른 날 다시 할 수 있다는 한 줄(버튼은 아직 없다)
  check(await page.locator('dialog[open] .circuit-retry').count() === 0, '오늘 기록에 다시 하기 버튼이 있습니다');
  check((await text(page, 'dialog[open] .circuit-retry-why')).includes('다른 날'), '다른 날 다시 할 수 있다는 한 줄이 없습니다');
  await page.locator('dialog[open] .circuit-result-close').click();
  // 다시 하기에 쓸 본 운동은 이 폰에만(설정 묶음의 circuitSpecs) — 서버로 가는 기록(세션)에는 없다
  const stored = await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const day = saved.sessions.filter((item) => item.date === '2026-11-24')[0];
    const result = day.circuit[0];
    return { id: result.id, spec: Boolean(saved.settings.circuitSpecs && saved.settings.circuitSpecs[result.id]), inSession: JSON.stringify(day).includes('"movements"') };
  }, KEY);
  check(stored.spec, '다시 하기에 쓸 본 운동이 남지 않았습니다');
  check(!stored.inSession, '본 운동 구성이 세션 기록에 들어갔습니다');

  /* ── 3) 다음 날 — 서킷 기록 한 곳 → 같은 서킷 다시 하기 → 지난번보다 ─────── */
  await page.clock.setSystemTime(new Date(START + DAY));
  await page.reload();
  await tab(page, '기록');
  const card = page.locator('.circuit-bench-card');
  await card.waitFor();
  check(await card.locator('.circuit-record-recent').count() === 1, '서킷 기록에 최근 기록이 없습니다');
  check((await text(page, '.circuit-record-recent .circuit-record-name')) === '2바퀴', '최근 기록 숫자: ' + await text(page, '.circuit-record-recent .circuit-record-name'));
  await card.locator('.circuit-record-recent').click();
  await page.locator('dialog[open] .circuit-result-score').waitFor();
  const retry = page.locator('dialog[open] .circuit-retry');
  check(await retry.count() === 1, '지난 기록에 "같은 서킷 다시 하기"가 없습니다');
  check(await page.locator('dialog[open] .circuit-intensity-ask').count() === 0, '지난 기록에 강도 묻기가 있습니다');
  await retry.click();
  await page.locator('.circuit-card').waitFor();
  check((await text(page, '.circuit-retry-kicker')) === '다시 도전', '다시 도전 표시가 없습니다');
  check((await text(page, '.circuit-retry-note')).includes('2바퀴'), '지난번 숫자 줄: ' + await text(page, '.circuit-retry-note'));
  check(await page.locator('.circuit-pick-open, .circuit-choices').count() === 0, '다시 하기인데 방식 · 길이를 고를 수 있습니다');
  check((await text(page, '.circuit-format')).startsWith(`시간 안에 최대한 ${minutes}분`), '다시 하기 방식이 다릅니다: ' + await text(page, '.circuit-format'));
  const againNames = (await page.locator('.circuit-main-label ~ .circuit-moves').first().locator('.circuit-move-name').allTextContents()).map((name) => name.trim());
  check(againNames.join('|') === mainNames.join('|'), '다시 하기 동작이 다릅니다: ' + againNames.join(', ') + ' ≠ ' + mainNames.join(', '));
  check(await page.locator('.circuit-retry-undo').count() === 1, '원래 운동으로 돌아가기가 없습니다');
  await both(page, shot, '2-retry-card');
  // 다시 켜도 다시 하기 그대로
  await page.reload();
  await page.locator('.circuit-retry-kicker').waitFor();
  await amrapRun(page, 3, minutes);
  check((await text(page, 'dialog[open] .circuit-result-big .circuit-result-score')) === '3바퀴', '다시 한 큰 숫자: ' + await text(page, 'dialog[open] .circuit-result-score'));
  check((await text(page, 'dialog[open] .circuit-delta-line')) === '지난번보다 1바퀴 더', '견준 한 줄: ' + await text(page, 'dialog[open] .circuit-delta-line'));
  check((await text(page, 'dialog[open] .circuit-delta-was')).includes('2바퀴'), '지난번 숫자: ' + await text(page, 'dialog[open] .circuit-delta-was'));
  check(await page.evaluate(() => document.querySelector('dialog[open] .circuit-result-hero').nextElementSibling?.classList.contains('circuit-delta')), '견준 한 줄이 큰 숫자 바로 밑이 아닙니다');
  await both(page, shot, '3-result-compare', () => {
    const bodyNode = document.querySelector('dialog[open] .modal-body');
    if (bodyNode) bodyNode.scrollTop = 0;
    const modalNode = document.querySelector('dialog[open]');
    if (modalNode) modalNode.scrollTop = 0;
  });
  await page.locator('dialog[open] .circuit-result-close').click();
  await tab(page, '기록');
  await card.waitFor();
  check(await card.locator('.circuit-record-recent').count() === 2, '서킷 기록에 두 번이 없습니다');
  await both(page, shot, '4-records', '.circuit-bench-card');

  /* ── 4) 초보 — 막힌 방식은 흐린 줄과 까닭 ───────────────── */
  await freshStorage(page, url);
  await page.clock.setSystemTime(new Date(START + 2 * DAY));
  await page.goto(url);
  await onboard(page, { days: 3, level: '초보' });
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await page.locator('.circuit-card .circuit-pick-open').click();
  await page.locator('dialog[open] .circuit-pick-list').waitFor();
  const easy = await sheetRows(page);
  check(easy.map((row) => row.name).join('|') === '하고 쉬기|시간 안에 최대한|빨리 끝내기|1분마다', '초보 방식 줄: ' + easy.map((row) => row.name).join('|'));
  const off = easy.filter((row) => row.off);
  check(off.map((row) => row.name).join('|') === '시간 안에 최대한|빨리 끝내기', '초보 흐린 줄: ' + off.map((row) => row.name).join('|'));
  check(off.find((row) => row.name === '빨리 끝내기').line === '빨리 하려다 자세가 무너지기 쉬워 중급부터 합니다', '빨리 끝내기 까닭: ' + off[1].line);
  check(off.find((row) => row.name === '시간 안에 최대한').line === '처음 2주는 정한 개수로 익히고 3주째부터 합니다', '시간 안에 최대한 까닭: ' + off[0].line);
  check(await page.locator('dialog[open] .circuit-pick-off').evaluateAll((nodes) => nodes.every((node) => node.tagName !== 'BUTTON')), '흐린 줄이 눌립니다');
  await both(page, shot, '5-format-sheet-beginner');
  await page.locator('dialog[open] .modal-close').first().click();

  /* ── 5) 풀업 — 최근 풀업 6개 + 풀업 바 ─────────────────── */
  await freshStorage(page, url);
  await page.clock.setSystemTime(new Date(START + 2 * DAY));
  await page.goto(url);
  await onboard(page, { days: 4 });
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const sets = [6, 6, 5].map((reps) => ({ exerciseId: 'pull-up', weightKg: 0, reps, rir: 2 }));
    saved.sessions = (saved.sessions || []).concat([{ id: 'seed-2026-11-20', date: '2026-11-20', sets, updatedAt: '2026-11-20T20:00:00.000Z' }]);
    localStorage.setItem(key, JSON.stringify(saved));
  }, KEY);
  let found = false;
  const formats = ['하고 쉬기', '시간 안에 최대한', '빨리 끝내기', '1분마다', '한 바퀴마다 늘리기', '긴 목록 한 번에'];
  for (let day = 2; day < 8 && !found; day += 1) {
    await page.clock.setSystemTime(new Date(START + day * DAY));
    await page.reload();
    await tab(page, '오늘');
    await page.waitForSelector('.circuit-swap-link, .circuit-card');
    if (!(await page.locator('.circuit-card').count())) await page.locator('.circuit-swap-link').click();
    await page.locator('.circuit-card').waitFor();
    for (const format of formats) {
      await pickCircuitFormat(page, format);
      const names = (await page.locator('.circuit-main-label ~ .circuit-moves').first().locator('.circuit-move-name').allTextContents()).map((name) => name.trim());
      if (names.includes('풀업')) { found = true; break; }
    }
  }
  check(found, '풀업 기록과 풀업 바가 있는데 서킷에 풀업이 한 번도 안 나옵니다');
  check((await text(page, '.circuit-card .circuit-kit')).includes('풀업 바'), '준비물에 풀업 바가 없습니다: ' + await text(page, '.circuit-card .circuit-kit'));
  const pullRow = page.locator('.circuit-main-label ~ .circuit-moves .circuit-move', { hasText: '풀업' }).first();
  const pullAmount = (await pullRow.locator('.circuit-move-amount').textContent()).trim();
  check(/^\d+(회|개)/.test(pullAmount), '풀업 분량: ' + pullAmount);
  // 풀업 줄이 보이게(아래 시작 버튼에 가리지 않게)
  await both(page, shot, '6-card-pullup', () => {
    const row = [...document.querySelectorAll('.circuit-main-label ~ .circuit-moves .circuit-move')].find((node) => node.textContent.includes('풀업'));
    row?.scrollIntoView({ block: 'center' });
  });
  // 없는 기구가 있어요 — 풀업 바가 목록에
  await page.locator('.circuit-gear-link').click();
  await page.locator('dialog[open] .circuit-gear-list').waitFor();
  check(await page.locator('dialog[open] .circuit-gear-row[data-gear="pull-up-bar"]').count() === 1, '없는 기구 목록에 풀업 바가 없습니다');
  await page.locator('dialog[open] .circuit-gear-cancel').click();
}

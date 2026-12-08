// 처음 온 사람의 큰 길 한 바퀴 — 처음 설정 → 혼자 하는 날(중간에 바꾸기) → PT 날 → 서킷 날 → 기록 → 다음 주 쉬는 요일 → 홈짐.
//   한 화면에서 서로 다른 말을 하던 곳이 다시 생기지 않는지 본다(전체 걷기 점검에서 고친 것):
//   · 오늘의 마무리 한 줄 · 카드에 분이 두 번("아주 쉽게 10분 · 10분") 붙지 않는다
//   · 마지막 종목을 다 하면 "N세트 모두 끝 · 모두 마쳤습니다" 아래에 빨간 "여기까지 · 계획한 N세트를 마쳤습니다"를 또 하지 않는다
//   · 마무리 운동 "오늘은 건너뛰기"가 꾸밈 없는 회색 칸이 아니다(어두운 화면에서 흰 칸에 흐린 글자였다)
//   · 바꾸기 뒤 안내("…로 바꿨습니다 · 되돌리기")가 아래 큰 버튼(바로 다음 세트 · PT 버튼 줄)을 덮지 않는다
//   · 일찍 끝낼 때 남은 것 줄이 "· 외 N개"가 아니다 · 기록의 그날 창이 없는 단추("완료 › 보기")를 말하지 않는다
//   · 서킷 근력 파트의 위 줄은 전체 차례("전체 1 / 8")라고 밝힌다 — 큰 배지(이 종목 세트 "1/4")와 헷갈리지 않게
//   · 계획상 쉬는 요일에 오늘 화면이 "쉬는 요일"이면 기록 탭의 오늘 칸도 휴식(전에는 "상체 ②")
//   · 홈짐 — 없는 기구라 바꾼 종목 알림은 한 칸, 다음 주 한 줄은 오늘 목록에 있는 이름으로
//   · 기능 이름에 "크로스핏"이 없다(목표 · 묶기)
//   점검 결정(DECISIONS) — 끝 카드에 "운동 더 하기"를 두 번 두지 않는다 · 서킷 날도 같은 끝 카드 · 목표 고르기는 한 곳(섞어 고르기 ·
//   이번 과정 목표 · 반복 스타일은 접어 둔다) · "다음 주 …" 한 줄은 첫 운동 뒤 운동하는 날에만 · 쉬는 요일의 운동 시작은 테두리 버튼 ·
//   내 선수 카드는 쉬운 말 · 한글 라벨은 고정폭 글꼴이 아니다 · 서킷 길이 · 강도는 한 줄 · 과정 몇 주차는 칸 수와 같게 ·
//   스트레칭 · 서킷 근력 파트 첫 화면에 앞 단계의 말이 남지 않는다 · 바꾸기 뒤 "1 / 6"이 그대로 · 운동 시작은 바로(시간 · 코치는 제목 아래) ·
//   혼자 화면의 "‹ 이전" · PT "‹ 목록"은 운동 안의 목록 창
import {
  begin, check, choosePt, doneSet, focusPhase, gymTab, leaveFocus, monoKorean, ptMenu, ptPause, restGuideOff, runUntil, skipRest, stageMenu, tab, walkWizard,
} from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

/** 아래에 붙은 큰 버튼과 안내가 겹치지 않는다 */
async function toastClearOfDock(page, where) {
  const box = await page.evaluate(() => {
    const toast = document.getElementById('pt-toast');
    const dock = document.querySelector('#solo-stage .stage-dock, #focus:not([hidden]) .focus-dock');
    if (!toast || !dock) return null;
    return { toast: toast.getBoundingClientRect().bottom, dock: dock.getBoundingClientRect().top };
  });
  check(box, where + ': 바꾸기 안내 또는 아래 버튼이 없습니다');
  check(box.toast <= box.dock + 1, where + ': 안내가 아래 버튼을 덮습니다 (안내 아래 ' + Math.round(box.toast) + ' · 버튼 위 ' + Math.round(box.dock) + ')');
}

/** 390 밝게 · 390 어둡게 · 360 밝게 — selector가 있으면 그것을 가운데로 */
async function trio(page, shot, name, selector) {
  // 앞에서 뜬 안내(가짜 시계라 저절로 안 사라진다)는 치운다 — 찍는 화면을 가리지 않게
  await page.evaluate(() => { const toast = document.getElementById('pt-toast'); if (toast) toast.remove(); });
  const reveal = async () => {
    if (selector) await page.evaluate((sel) => { const node = document.querySelector(sel); if (node) node.scrollIntoView({ block: 'center' }); }, selector);
  };
  await reveal();
  await shot(name + '-390-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(name + '-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(100);
  await reveal();
  await shot(name + '-360-light');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
}

/** 한글 라벨에 고정폭 글꼴이 없다 — 고정폭은 숫자 · 시계 · 무게에만 */
async function sansLabels(page, where) {
  const found = await monoKorean(page);
  check(found.length === 0, where + ': 한글 라벨이 고정폭 글꼴입니다 — ' + found.join(' / '));
}

async function reloadOn(page, when) {
  await page.clock.setSystemTime(new Date(when));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '오늘');
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') }); // 월요일
  await page.goto(url);

  /* ── 1) 처음 설정 — 다이어트 · 처음입니다 · 여성 · 주 3회 ───────────── */
  await walkWizard(page, { goal: 'cut', level: '초보', sex: '여성', days: 3, weight: 58 });
  await page.waitForSelector('.tabbar [role="tab"]');
  check((await text(page, '.today-day')).startsWith('오늘은 전신'), '첫날이 전신이 아닙니다: ' + await text(page, '.today-day'));
  const finisherLine = await text(page, '.finisher-line');
  check(/분$/.test(finisherLine) && !/(\d+분) · \1$/.test(finisherLine.replace('마지막에', '').trim()), '마무리 한 줄에 분이 두 번: ' + finisherLine);
  // 첫 운동 전에는 "다음 주 … 다른 종목으로" 한 줄이 없다
  check(await page.locator('.variety-line').count() === 0, '첫 운동 전인데 다음 주 한 줄이 있습니다: ' + await text(page, '.variety-line'));
  // 몇 분 · 누구랑은 제목 아래 한 줄(누르면 오늘 조정) — 운동 시작은 묻지 않고 바로
  check(/^약 \d+분 · 혼자바꾸기 ›$/.test(await text(page, 'button.today-plan')), '제목 아래 시간 · 코치 줄: ' + await text(page, '.today-plan'));
  await sansLabels(page, '오늘');
  await trio(page, shot, 'd14-today-header');

  /* ── 2) 혼자 하는 날 — 한 세트 → 쉬는 동안 다른 운동으로 바꾸기 → 끝까지 → 요약 → 기록 ──── */
  await begin(page);
  check(await page.locator('dialog[open]').count() === 0, '운동 시작을 눌렀는데 묻는 창이 떴습니다');
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  const firstLift = await text(page, '#solo-stage .stage-name');
  await doneSet(page);
  const countBefore = await text(page, '#solo-stage .progress-count');
  await sansLabels(page, '혼자 운동 화면');
  await stageMenu(page, '다른 운동으로 바꾸기');
  await sansLabels(page, '바꾸기 창');
  await page.locator('dialog[open] .swap-row').first().click();
  await page.locator('#pt-toast').waitFor();
  await toastClearOfDock(page, '혼자 · 쉬는 동안 바꾼 뒤');
  // 바꾼 운동은 원래 운동과 한 자리 — "1 / 6"이 "2 / 7"이 되지 않는다
  check(await text(page, '#solo-stage .progress-count') === countBefore, '바꾼 뒤 몇 번째 운동이 바뀌었습니다: ' + countBefore + ' → ' + await text(page, '#solo-stage .progress-count'));
  await shot('1-solo-swap');
  // ‹ 이전 — 앞 운동(바꾸기 전 원래 운동, 끝낸 1세트)을 보여 준다. 아래 "다음 운동 ›"으로 돌아온다(아래 줄이 잇는다)
  const prevSolo = page.locator('#solo-stage .stage-prev');
  check(await prevSolo.count() === 1, '혼자 화면에 "‹ 이전"이 없습니다');
  await prevSolo.click();
  check(await text(page, '#solo-stage .stage-name') === firstLift, '"‹ 이전"이 앞 운동으로 가지 않았습니다: ' + await text(page, '#solo-stage .stage-name'));
  check((await text(page, '#solo-stage .stage-set-label')).endsWith('모두 끝'), '앞 운동의 끝낸 세트가 그대로가 아닙니다: ' + await text(page, '#solo-stage .stage-set-label'));
  for (let guard = 0; guard < 80; guard += 1) {
    if (await page.locator('dialog[open]').count()) { await page.locator('dialog[open] .modal-close').first().click(); continue; }
    await skipRest(page);
    const done = page.locator('#solo-stage .now-done');
    const next = page.locator('#solo-stage .now-next');
    if (await done.count()) await done.click();
    else if (await next.count()) await next.click();
    else break;
  }
  // 마지막 종목까지 다 했다 — "모두 끝"과 같은 말을 빨간 "여기까지"로 또 하지 않는다
  check((await text(page, '#solo-stage .stage-set-label')).endsWith('세트 모두 끝'), '마지막 종목을 다 하지 못했습니다: ' + await text(page, '#solo-stage .stage-set-label'));
  const verdicts = await page.locator('#solo-stage .decision').allTextContents();
  check(!verdicts.some((line) => /계획한 \d+세트를 마쳤습니다\.$/.test(line.trim())), '다 했는데 "계획한 N세트를 마쳤습니다"를 또 합니다: ' + verdicts.join(' / '));
  // 마무리 운동 카드 — 제목에 분이 한 번, 건너뛰기는 글자 링크(꾸밈 없는 회색 칸이 아니다)
  const card = page.locator('.finisher-card');
  check(await card.count() === 1, '다이어트 목표인데 마무리 운동 카드가 없습니다');
  const head = await text(page, '.finisher-card .sheet-head');
  check(!/(\d+분)\s*\1/.test(head) && (head.match(/\d+분/g) || []).length === 1, '마무리 카드 제목에 분이 두 번: ' + head);
  const skipLook = await page.locator('.finisher-card .finisher-skip').evaluate((node) => {
    const style = getComputedStyle(node);
    return { bg: style.backgroundColor, border: style.borderTopStyle };
  });
  check(skipLook.bg === 'rgba(0, 0, 0, 0)' && skipLook.border === 'none', '"오늘은 건너뛰기"가 꾸밈 없는 칸입니다: ' + JSON.stringify(skipLook));
  await page.locator('.finisher-card').scrollIntoViewIfNeeded();
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot('2-solo-last-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.locator('.finisher-card .finisher-skip').click();
  // 마무리 운동을 건너뛰면 아래 버튼이 "오늘 운동 완료 · 요약 보기"
  await page.locator('#screen button.finish', { hasText: '요약' }).first().click();
  await page.locator('dialog[open] .summary-foot').waitFor();
  // 요약 창 — "처음 운동한 다음 날" 같은 라벨도 본문 글꼴(전: e2e-walk/after/w1-23-summary)
  await sansLabels(page, '요약 창');
  await page.locator('dialog[open] .notice .label').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot('d10-font-after-summary-390-light');
  await page.locator('dialog[open]').getByRole('button', { name: '오늘 마치기' }).click();
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  await page.locator('.done-card').waitFor();
  // 끝 카드 — "오늘 한 번 더 운동하기" 창에 "운동 더 하기"가 있으니 카드에는 요약 다시 보기 · 이어서 하기만
  check(await page.locator('.done-card .second-open').count() === 1, '끝 카드에 오늘 한 번 더 운동하기가 없습니다');
  const doneLinks = (await page.locator('.done-card .closed-link').allTextContents()).map((t) => t.trim());
  check(doneLinks.join('|') === '요약 다시 보기|아직 안 끝났습니다 — 이어서 하기', '끝 카드 링크: ' + doneLinks.join('|'));
  await sansLabels(page, '끝 카드');
  await trio(page, shot, 'd01-done-strength');
  await page.locator('.done-card .second-open').click();
  check(await page.locator('dialog[open] .second-more').count() === 1, '창에 운동 더 하기 줄이 없습니다');
  await page.locator('dialog[open] .modal-close').first().click();
  await tab(page, '기록');
  const recent = page.locator('.sheet', { has: page.locator('h3', { hasText: '최근 운동' }) });
  check((await text(page, '.sheet:has(h3:text-is("최근 운동")) .sheet-head .meta')) === '운동한 날 1일', '최근 운동 머리: ' + await recent.locator('.sheet-head .meta').textContent());
  await recent.locator('.history-row').first().click();
  const dayNote = await text(page, 'dialog[open]');
  check(!dayNote.includes('완료 › 보기'), '그날 창이 없는 단추를 말합니다: ' + dayNote.slice(-80));
  check(dayNote.includes('오늘 탭에서 고칩니다'), '오늘 기록을 어디서 고치는지 말하지 않습니다');
  await page.locator('dialog[open] .modal-close').first().click();
  await tab(page, '오늘');

  /* ── 3) PT 날(수요일) — 몸 풀기 · 워밍업 · 세트 · 쉬는 동안 바꾸기 · 멈춤 · 목록 · 다시 열기 · 마지막 세트 · 스트레칭 ─ */
  await reloadOn(page, '2026-12-09T18:00:00+09:00');
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  await runUntil(page, 'prep', { maxMs: 10000, stepMs: 500 });
  await ptMenu(page, '몸 풀기 건너뛰기');
  await runUntil(page, ['warm', 'count', 'ready'], { maxMs: 60000, stepMs: 1000 });
  for (let i = 0; i < 40 && await focusPhase(page) !== 'count'; i += 1) {
    const phase = await focusPhase(page);
    if (phase === 'warm' || phase === 'ready') await page.locator('#focus .focus-go').click().catch(() => {});
    await page.clock.runFor(1000);
  }
  await sansLabels(page, 'PT 세트 준비');
  // PT 자세히에 기계 세팅 칸이 없다
  check(await page.locator('#focus .setting-input').count() === 0, 'PT 화면에 기계 세팅 칸이 남아 있습니다');
  for (let i = 0; i < 240 && !/^\d+$/.test(await text(page, '#focus-num')); i += 1) await page.clock.runFor(500);
  await page.locator('#focus .focus-go').click();
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 });
  await ptMenu(page, '다른 운동으로 바꾸기');
  await page.locator('dialog[open] .swap-row').first().click();
  await page.locator('#pt-toast').waitFor();
  await toastClearOfDock(page, 'PT · 쉬는 동안 바꾼 뒤');
  await shot('3-pt-swap');
  await ptPause(page);
  check(await focusPhase(page) === 'paused', 'PT가 멈추지 않습니다');
  // ‹ 목록은 운동 안의 목록 창 — 오늘 화면으로는 그 창의 "오늘 화면으로 나가기"
  await page.locator('#focus .focus-back').click();
  check(await page.locator('dialog[open] .focus-list').count() === 1 && await focusPhase(page) === 'paused', '‹ 목록이 운동 안의 목록 창이 아닙니다');
  await page.locator('dialog[open] .modal-close').first().click();
  await leaveFocus(page);
  check((await text(page, '.start-cta')).startsWith('이어서 하기'), '목록에서 이어서 하기가 없습니다');
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"], #focus:not([hidden])');
  await page.locator('.start-cta').click();
  await page.clock.runFor(500);
  let lastSet = false;
  for (let i = 0; i < 220 && await focusPhase(page) !== 'cool'; i += 1) {
    const phase = await focusPhase(page);
    if (phase === 'count') {
      if ((await text(page, '#focus .focus-skip-main')) === '운동 끝내기') {
        for (let j = 0; j < 240 && !/^\d+$/.test(await text(page, '#focus-num')); j += 1) await page.clock.runFor(500);
        await page.locator('#focus .focus-go').click();
        lastSet = true;
      } else await page.locator('#focus .focus-skip').click();
    } else if (phase === 'warm') await page.locator('#focus .focus-skip').click().catch(() => {});
    else if (phase === 'rest' || phase === 'ready' || phase === 'paused') await page.locator('#focus .focus-go').click();
    await page.clock.runFor(500);
  }
  check(lastSet, 'PT 마지막 세트를 하지 못했습니다');
  // 마무리 유산소(다이어트)가 있으면 건너뛰고 스트레칭으로
  await runUntil(page, 'cool', { maxMs: 20000, stepMs: 500 }).catch(async () => {
    if (await page.locator('.finisher-skip').count()) await page.locator('.finisher-skip').click();
    await runUntil(page, 'cool', { maxMs: 20000, stepMs: 500 });
  });
  // 스트레칭 화면 말풍선 — 마지막 세트에 한 말이 남지 않는다(비었거나 스트레칭 말)
  const coolSay = await text(page, '#coach-say');
  const coolName = await text(page, '.pt-cool-name');
  check(coolSay === '' || coolSay.includes(coolName.split(' ')[0]) || /스트레칭/.test(coolSay), '스트레칭 화면에 앞 말이 남았습니다: ' + coolSay);
  await page.locator('#screen .pt-cool-actions button', { hasText: '스트레칭 끝내기' }).click();
  await page.clock.runFor(500);
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  await page.locator('#focus .focus-go', { hasText: '요약 보기' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: '오늘 마치기' }).click();
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  await page.locator('.done-card').waitFor();
  // 다음 날들은 혼자로
  await tab(page, '내 정보');
  await page.locator('.coach-settings .coach-mode', { hasText: '혼자' }).click();
  await tab(page, '오늘');

  /* ── 4) 서킷 날(금요일) — 방식 고르기 · 근력 파트 · 자리 만들기 · 본 운동 · 결과 · 기록 ──────── */
  await reloadOn(page, '2026-12-11T18:00:00+09:00');
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  // 길이 · 강도는 한 줄 — "45분 · 강도 기본 · 바꾸기 ›", 누르면 원래 버튼
  check(await page.locator('.circuit-card .circuit-length').count() === 0, '서킷 길이 버튼이 처음부터 펼쳐져 있습니다');
  check(/^\d+분 · 강도 기본$/.test(await text(page, '.circuit-choices-now')), '서킷 길이 · 강도 한 줄: ' + await text(page, '.circuit-choices-toggle'));
  await trio(page, shot, 'd11-circuit-collapsed', '.circuit-choices');
  // 방식 고르기 — 지금 것이 아니고 흐리지 않은(초보가 고를 수 있는) 첫 줄로
  await page.locator('.circuit-card .circuit-pick-open').click();
  const pickable = page.locator('dialog[open] button.circuit-pick-row:not(.circuit-pick-off):not([aria-current="true"])');
  check(await pickable.count() >= 1, '방식 고르기에 고를 줄이 없습니다');
  const picked = ((await pickable.first().locator('.name').textContent()) || '').trim();
  await pickable.first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check((await text(page, '.circuit-format')).startsWith(picked.slice(0, 4)), '고른 방식(' + picked + ')이 카드에 없습니다: ' + await text(page, '.circuit-format'));
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  const phase = () => page.evaluate(() => document.getElementById('focus').dataset.phase);
  for (let guard = 0; guard < 6 && await phase() !== 'circuit-ready'; guard += 1) {
    await page.waitForSelector('#focus[data-phase="circuit-ready"], #focus[data-phase="circuit-strength"], #focus[data-phase="circuit-setup"], #focus[data-phase="circuit-practice"]');
    const now = await phase();
    if (now === 'circuit-strength') {
      const pos = await text(page, '.focus-pos');
      check(/^근력 파트 · 전체 1 \/ \d+$/.test(pos), '근력 파트 위 줄이 전체 차례라고 밝히지 않습니다: ' + pos);
      // 몸 풀기 말이 근력 파트 첫 화면에 남지 않는다
      check(!(await text(page, '#focus-say')).startsWith('몸부터'), '근력 파트에 몸 풀기 말이 남았습니다: ' + await text(page, '#focus-say'));
      await page.locator('.circuit-skip').click();
    } else if (now === 'circuit-setup') await page.locator('.circuit-setup-done').click();
    else if (now === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  }
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  // 본 운동 1분 → ⋯ › 그만하기(여기까지 기록) → 결과
  await page.clock.runFor(60000);
  await page.locator('.circuit-menu').click();
  await page.locator('dialog[open] .circuit-menu-stop').click();
  await page.locator('dialog[open] .circuit-stop').click();
  await page.locator('dialog[open] .circuit-result-score').waitFor();
  await shot('4-circuit-result');
  await page.locator('dialog[open] .circuit-result-close').click();
  // 서킷 날도 근력 날과 같은 끝 카드 — 서킷 한 줄 · 조용한 "오늘 한 번 더 운동하기"(창의 근력 줄은 "오늘 근력 운동도 하기")
  await page.locator('.done-card .circuit-done-line').waitFor();
  check(await text(page, '.done-card .done-title') === '오늘 운동을 마쳤습니다.', '서킷 끝 카드 제목: ' + await text(page, '.done-card .done-title'));
  check(await page.locator('.circuit-card').count() === 0, '서킷을 마쳤는데 오늘 서킷 계획이 그대로 있습니다');
  await trio(page, shot, 'd07-done-circuit');
  await page.locator('.done-card .second-open').click();
  check(await text(page, 'dialog[open] .second-row .name') === '오늘 근력 운동도 하기', '서킷 뒤 창의 근력 줄: ' + await text(page, 'dialog[open] .second-row .name'));
  await page.locator('dialog[open] .modal-close').first().click();
  await tab(page, '기록');
  // 내 선수 카드 — 쉬운 말("다음 단계까지 N점 · 시즌 끝까지 N일"), 걸음 숫자 · 대회 없이
  const seasonText = await text(page, '.season-card');
  check(/다음 단계까지 \d+점/.test(seasonText) && /시즌 끝까지 \d+일/.test(seasonText) && !/[ⅠⅡⅢ]|대회/.test(seasonText), '내 선수 카드: ' + seasonText);
  await sansLabels(page, '기록 탭');
  await trio(page, shot, 'd09-season-card', '.season-card');
  check(await page.locator('.sheet h3', { hasText: '서킷 기록' }).count() === 1, '기록 탭에 서킷 기록이 없습니다');
  check(await page.locator('.history-row.history-circuit').count() === 1, '최근 운동에 서킷 날이 없습니다');
  // 서킷만 한 오늘도 한 날 — 약속 칸이 "지켰습니다"인데 리포트가 "2번 했습니다 · 계획은 3번"이라고 하지 않는다
  const kept = (await text(page, '.streak-card .streak-msg')).includes('약속을 지켰습니다');
  const nudge = await text(page, '.report-nudge');
  check(kept, '월 · 수 · 금(서킷)을 다 했는데 약속 칸이: ' + await text(page, '.streak-card'));
  check(!nudge || !/계획은 \d+번이었습니다/.test(nudge), '약속을 지켰는데 리포트가 모자랐다고 합니다: ' + nudge);
  await page.locator('.sheet', { has: page.locator('h3', { hasText: '서킷 기록' }) }).scrollIntoViewIfNeeded();
  await shot('4-records-circuit');

  /* ── 5) 다음 주 화요일 — 월요일을 했으면 오늘은 계획상 쉬는 요일: 오늘 화면과 기록 탭이 같은 말 ──── */
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const slots = saved.program.templates[0].slots;
    saved.sessions = (saved.sessions || []).concat([{
      id: 'walk-2026-12-14', date: '2026-12-14', updatedAt: '2026-12-14T10:00:00Z',
      sets: slots.flatMap((slot) => [1, 2].map(() => ({ exerciseId: slot.exerciseId, weightKg: 10, reps: 8, rir: 2 }))),
    }]);
    localStorage.setItem(key, JSON.stringify(saved));
  }, KEY);
  await reloadOn(page, '2026-12-15T18:00:00+09:00');
  check((await text(page, '.today-title')) === '오늘은 쉬는 요일입니다', '화요일 제목: ' + await text(page, '.today-title'));
  // 쉬는 요일 — 운동 시작은 테두리 버튼, 다음 주 한 줄은 없다
  check(await page.locator('.start-cta.start-soft').count() === 1, '쉬는 요일인데 운동 시작이 채운 버튼입니다');
  const softLook = await page.locator('.start-cta').evaluate((node) => getComputedStyle(node).backgroundColor !== getComputedStyle(node).borderTopColor);
  check(softLook, '쉬는 요일 운동 시작이 테두리 버튼이 아닙니다');
  check(await page.locator('.variety-line').count() === 0, '쉬는 요일에 다음 주 한 줄이 있습니다');
  await trio(page, shot, 'd05-rest-weekday');
  await tab(page, '기록');
  const todayCell = page.locator('.week-strip .day.is-today');
  check((await todayCell.locator('.day-name').textContent()).trim() === '휴식', '오늘 화면은 쉬는 요일인데 기록 탭 오늘 칸은: ' + await todayCell.textContent());
  check(await page.locator('.week-strip .day.planned').count() === 2, '남은 두 번이 수 · 금 칸에 없습니다');
  await page.locator('.week-strip').scrollIntoViewIfNeeded();
  await shot('5-rest-week');
  await tab(page, '오늘');

  /* ── 6) 홈짐(덤벨뿐) — 없는 기구 알림은 한 칸, 다음 주 한 줄은 오늘 목록의 이름으로 ──────────── */
  await gymTab(page);
  await page.locator('.gym-here').getByRole('button', { name: '기구 고치기' }).click();
  await page.locator('dialog .chip-row .pick', { hasText: '홈짐' }).click();
  await page.locator('dialog[open] .modal-close').click();
  await reloadOn(page, '2026-12-16T18:00:00+09:00'); // 수요일 — 운동하는 날
  const notices = await page.locator('#screen .notice').allTextContents();
  const equipNotices = notices.filter((line) => /없는 기구/.test(line));
  check(equipNotices.length === 1, '없는 기구 알림이 ' + equipNotices.length + '칸입니다: ' + equipNotices.join(' / '));
  check(/^기구\s*집에 없는 기구라 \d+개 종목을 비슷한 것으로 바꿨습니다 · .+ → .+ 외 \d+개$/.test(equipNotices[0].replace(/\s+/g, ' ').trim()), '없는 기구 알림: ' + equipNotices[0]);
  const names = await page.locator('.simple-row .name').allTextContents();
  const variety = await text(page, '.variety-line');
  if (variety) {
    const kept = (variety.split(' · ').slice(1).join(' · ').replace(/(?: 외 \d+개)?[은는] 그대로$/, '')).split(' · ').filter(Boolean);
    check(kept.every((name) => names.map((n) => n.trim()).includes(name)), '다음 주 한 줄이 오늘 목록에 없는 종목을 말합니다: ' + variety + ' / 오늘: ' + names.join(', '));
  }
  check(!/등은 그대로/.test(variety), '다음 주 한 줄의 "등"이 부위로 읽힙니다: ' + variety);
  await shot('6-home-today');

  /* ── 7) 기능 이름에 "크로스핏"이 없다 — 목표 바꾸기 · 처음 설정과 같은 이름 ─────────────── */
  await tab(page, '내 정보');
  await page.locator('.me-sections button', { hasText: '설정' }).click();
  // 목표 고르기는 한 곳 — 따로 있던 "이번 과정 목표" 카드 · 반복 · 강도의 스타일 칩이 없다
  check(await page.locator('.sheet.block-style, .block-toggle').count() === 0, '내 정보에 이번 과정 목표 카드가 또 있습니다');
  check(await page.locator('.rep-settings .rep-style-pick').count() === 0, '반복 · 강도에 스타일 칩이 또 있습니다');
  // 과정 몇 주차 — 바로 아래 주마다 칸 수와 같은 수로
  const boxes = await page.locator('.roadmap-week').count();
  const summaryLine = await text(page, '.sheet:has(h3:text-is("프로그램")) .sheet-body > .hint-line');
  check(summaryLine.includes(boxes + '주 과정(마지막 주는 가볍게) 중 '), '과정 몇 주차가 칸 수(' + boxes + ')와 다릅니다: ' + summaryLine);
  await sansLabels(page, '내 정보');
  await page.getByRole('button', { name: '운동 횟수 · 목표 바꾸기' }).click();
  const sheet = await text(page, 'dialog[open]');
  check(!sheet.includes('크로스핏'), '목표 이름에 크로스핏: ' + (sheet.match(/.{0,20}크로스핏.{0,10}/) || [''])[0]);
  const personas = (await page.locator('dialog[open] .goal-persona .choice-title').allTextContents()).map((line) => line.replace('✓', '').trim());
  check(personas.join(',') === '다이어트,힘,근육 키우기,근력+감량,체력', '목표 바꾸기 이름이 처음 설정과 다릅니다: ' + personas.join(','));
  // 섞어 고르기는 조용한 링크 뒤에 — 누르면 목표 칸이 펼쳐진다
  check(await page.locator('dialog[open] .plan-goal').count() === 0, '섞어 고르기가 처음부터 펼쳐져 있습니다');
  check(await text(page, 'dialog[open] .plan-mix-toggle') === '직접 섞어 고르기 ›', '섞어 고르기 링크: ' + await text(page, 'dialog[open] .plan-mix-toggle'));
  await sansLabels(page, '목표 바꾸기 창');
  await trio(page, shot, 'd02-goal-sheet');
  await page.locator('dialog[open] .plan-mix-toggle').click();
  check(await page.locator('dialog[open] .plan-goal').count() >= 4, '섞어 고르기를 눌렀는데 목표 칸이 없습니다');
  // 자세히 — 이번 과정 목표(쉬운 이름) · 평소 반복 스타일
  await page.locator('dialog[open] .plan-more-toggle').click();
  const styles = (await page.locator('dialog[open] .plan-more .block-style .choice-title').allTextContents()).join(' / ');
  check(styles.includes('최고 무게 확인') && styles.includes('짧게 쉬며 몰아 하기') && styles.includes('체력 위주') && !/고밀도|한계 돌파|컨디셔닝/.test(styles), '이번 과정 목표 이름: ' + styles);
  check(await page.locator('dialog[open] .plan-more .rep-style-pick').count() === 5, '자세히에 평소 반복 스타일이 없습니다');
  await trio(page, shot, 'd02b-goal-sheet-more', 'dialog[open] .plan-more');
}

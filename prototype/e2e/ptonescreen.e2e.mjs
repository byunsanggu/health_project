// PT 모드의 운동 화면은 집중 화면 하나뿐 — 목록 화면(세트 줄 · 머리띠의 PT 끄기 · 말풍선 · 자리 잡기 칸)은 어느 단계에서도 안 뜬다.
//   몸 풀기 · 운동 중에 PT 켜기(내 정보 · ⋯) · 워밍업 · 세트 준비 · 세는 중 · 휴식 · 멈춤 · 다시 열기 · 바꾸기 · 아파서 멈춤 ·
//   마지막 세트 · 마무리 스트레칭(그 화면이 따로 있다) · 다 끝냄.
//   · "‹ 목록"은 혼자 모드와 같이 오늘 화면으로(PT는 멈춤) → 이어서 하기로 집중 화면에 돌아온다. 휴대폰 뒤로가기도 같다.
//   · 처음 하는 종목의 첫 세트 전 — 간단히에 한 줄, 자세히에 자리 잡기 순서(기계 세팅 적는 칸은 없다).
//   · + 워밍업은 "워밍업 1/2"(세트 고치기)에서.
//   · 세트를 건너뛰면 화면 · 코치 말 · 세트 고치기 칸의 번호가 같다("3세트"). 예전 목록 화면은 "1세트"였다.
import { leaveFocus, begin, check, choosePt, focusPhase, focusText, onboard, ptGo, ptMenu, ptPause, restGuideOff, runUntil, startWorkout, tab, ptSetsEdit, setChips } from './lib.mjs';

// 예전 목록 화면(PT의 "자세히")에만 있던 것들
const CLASSIC = ['.progress-head', '.pt-toggle', '.set-track', '.set-strip', '.set-box', '.pt-panel', '.pt-go', '.pt-focus-back',
  '.warmup-add', '.now-done', '.end-workout', '#solo-stage', '#coach-say', '#screen .setup-box', '#screen .setting-input'];

async function noClassic(page, where, { cool = false } = {}) {
  const seen = await page.evaluate((sels) => {
    const shown = (node) => node.getClientRects().length > 0;
    const out = sels.filter((sel) => [...document.querySelectorAll(sel)].some(shown));
    // 숨겨 둔 #screen에도 그리지 않는다
    if (document.querySelector('#screen .set-box, #screen .progress-head, #screen .pt-toggle, #screen .set-track')) out.push('#screen 안의 목록 화면');
    return out;
  }, cool ? CLASSIC.filter((sel) => sel !== '#coach-say') : CLASSIC);
  check(seen.length === 0, where + ': 목록 화면이 보입니다 — ' + seen.join(' '));
  if (cool) return;
  const on = await page.evaluate(() => !document.getElementById('focus').hidden && document.getElementById('screen').hidden);
  check(on, where + ': PT 집중 화면이 아닙니다 (지금 ' + await focusPhase(page) + ')');
}

async function both(page, shot, name) {
  await shot(name + '-390');
  await page.setViewportSize({ width: 360, height: 640 });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), name + ': 360px에서 가로로 넘칩니다');
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
}

const reps = async (page) => {
  const text = await page.locator('#focus-num').textContent().catch(() => '');
  return /^\d+$/.test(text) ? Number(text) : 0;
};
const goText = async (page) => ((await page.locator('#focus .focus-go').textContent().catch(() => '')) || '').trim();
const skipText = async (page) => ((await page.locator('#focus .focus-skip-main').textContent().catch(() => '')) || '').trim();

async function untilRep(page) {
  for (let i = 0; i < 240 && await reps(page) < 1; i += 1) await page.clock.runFor(500);
  check(await reps(page) >= 1, '세기가 시작되지 않았습니다');
}

async function closeDetail(page) {
  const toggle = page.locator('#focus .focus-detail-toggle');
  if (await toggle.count() && await toggle.getAttribute('aria-expanded') === 'true') await toggle.click();
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await choosePt(page);

  // 1) 몸 풀기 — 집중 화면 하나. 막 시작하고 오늘 화면으로 나가면(‹ 목록 › 오늘 화면으로 나가기) 혼자 모드와 같이 시작을 없던 일로
  await begin(page);
  await runUntil(page, 'prep');
  await noClassic(page, '몸 풀기');
  await leaveFocus(page);
  check(await focusPhase(page) === null, '나가기를 눌렀는데 PT 화면이 남았습니다');
  check((await page.locator('.start-cta').textContent()) === '운동 시작', '막 시작하고 나왔는데 버튼이: ' + await page.locator('.start-cta').textContent());

  // 2) 운동 중에 PT 켜기(내 정보) — 혼자로 시작한 운동에서 PT를 고르면 오늘 화면이 곧바로 지금 세트의 집중 화면
  await tab(page, '내 정보');
  await page.locator('.coach-settings .coach-mode', { hasText: '혼자' }).click();
  await tab(page, '오늘');
  await startWorkout(page);
  await page.locator('#solo-stage').waitFor();
  await choosePt(page);
  await page.clock.runFor(300);
  await noClassic(page, '운동 중에 PT를 켬');
  const firstPhase = await runUntil(page, ['warm', 'count']);
  const first = (await focusText(page, '.focus-name-text')).trim();

  // 3) 처음 하는 종목의 첫 세트 전 — 간단히에 한 줄, 누르면 자세히에 자리 잡기 순서. 기계 세팅 적는 칸은 뺐다
  check(await page.locator('#focus .focus-first-hint').count() === 1, '처음 하는 종목인데 간단히에 자리 잡기 한 줄이 없습니다');
  await both(page, shot, '1-prep-hint');
  await page.locator('#focus .focus-first-hint').click();
  check((await focusText(page, '.focus-detail .focus-setup')).includes('자리 잡기'), '자세히에 자리 잡기 순서가 없습니다');
  check(await page.locator('#focus .focus-detail .focus-setup li').count() >= 2, '자리 잡기 순서가 비었습니다');
  check(await page.locator('#focus .setting-input, #focus .setting-row').count() === 0, '자세히에 기계 세팅 칸이 남아 있습니다');
  check(!(await focusText(page, '.focus-detail')).includes('기계 세팅'), '자세히에 "기계 세팅"이 남아 있습니다');
  await page.clock.runFor(400);
  check(await page.locator('#focus .focus-first-hint').count() === 0, '자세히를 펼쳤는데 간단히 한 줄이 남았습니다');
  await both(page, shot, '2-detail-setup');
  await closeDetail(page);

  // 4) + 워밍업 — "워밍업 1/2"를 누르면(준비 중이면 자세히의 "세트 고치기") 세트 고치기 칸에 + 워밍업 · − 워밍업
  if (await page.locator('#focus .focus-what .focus-sets-open').count()) await page.locator('#focus .focus-what .focus-sets-open').click();
  else { await ptSetsEdit(page); }
  const warmAdd = page.locator('#focus .pt-sets .pt-warm-add');
  check(await warmAdd.count() === 1, '세트 고치기 칸에 + 워밍업이 없습니다');
  const before = Number(((await focusText(page, '.pt-warm-foot .pt-sets-label')).match(/\d+/) || ['0'])[0]);
  await warmAdd.click();
  await page.clock.runFor(200);
  if (await page.locator('#focus .pt-warm-foot').count()) {
    const after = Number(((await focusText(page, '.pt-warm-foot .pt-sets-label')).match(/\d+/) || ['0'])[0]);
    check(after === before + 1, '+ 워밍업을 눌렀는데 워밍업이 ' + before + ' → ' + after);
  }
  const warmTotal = await page.evaluate(() => (document.querySelector('#focus .focus-what')?.textContent.match(/워밍업 \d+\/(\d+)/) || [])[1] || null);
  if (firstPhase === 'warm' && warmTotal) check(Number(warmTotal) === before + 1, '하는 중인 워밍업에 더한 것이 안 붙었습니다: ' + warmTotal);
  if (await page.locator('#focus .focus-fix', { hasText: '확인' }).count()) await page.locator('#focus .focus-fix', { hasText: '확인' }).click();
  await noClassic(page, '+ 워밍업 뒤');
  check(await focusPhase(page) === 'warm', '+ 워밍업 뒤에 워밍업이 아닙니다: ' + await focusPhase(page));

  // 5) 워밍업 건너뛰기 → 세트 준비 → 센다 → 세트 완료 → 휴식 — 내내 집중 화면
  await ptMenu(page, '워밍업 건너뛰기');
  await runUntil(page, 'count');
  await noClassic(page, '세트 준비');
  await untilRep(page);
  await noClassic(page, '세는 중');
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 });
  await noClassic(page, '휴식');

  // 6) "‹ 목록" — 운동 안의 목록 창(지금 · 남음 · 완료). 세트 고치기를 열었다 닫고 눌러도 운동 화면 그대로
  await page.locator('#focus button.set-chip.done').first().click();
  check(await page.locator('#focus .pt-sets').count() === 1, '세트 띠의 끝낸 칸을 눌렀는데 세트 고치기가 안 열립니다');
  await page.locator('#focus .pt-sets .focus-fix').click();
  await page.locator('#focus .focus-back').click();
  check(await page.locator('dialog[open] .focus-list').count() === 1, '"‹ 목록"이 목록 창을 안 엽니다');
  check(await focusPhase(page) === 'rest', '"‹ 목록"을 눌렀는데 운동 화면을 떠났습니다: ' + await focusPhase(page));
  await both(page, shot, '3a-list-sheet');
  // 오늘 화면으로 나가기 — PT는 멈추고, 이어서 하기로 이 화면에 돌아온다
  await page.locator('dialog[open] .focus-list-leave').click();
  check(await focusPhase(page) === null, '나가기를 눌렀는데 PT 화면이 남았습니다');
  check((await page.locator('.start-cta').textContent()).startsWith('이어서 하기'), '목록의 버튼이: ' + await page.locator('.start-cta').textContent());
  check(await page.locator('#pt-toast').count() === 1, '"PT를 멈췄습니다" 안내가 없습니다');
  await noClassic(page, '오늘 화면', { cool: true });
  await both(page, shot, '3-list');
  await page.locator('.start-cta').click();
  await page.clock.runFor(300);
  check(await focusPhase(page) === 'rest', '이어서 하기가 쉬던 화면으로 안 돌아갔습니다: ' + await focusPhase(page));
  await noClassic(page, '이어서 하기');
  // 휴대폰 뒤로가기도 같은 길
  await page.goBack({ waitUntil: 'commit' }).catch(() => null);
  await page.waitForTimeout(300);
  check(await focusPhase(page) === null && (await page.locator('.start-cta').textContent()).startsWith('이어서 하기'), '뒤로가기가 오늘 화면으로 안 갑니다');
  await page.locator('.start-cta').click();
  await page.clock.runFor(300);
  check(await focusPhase(page) === 'rest', '뒤로가기 뒤 이어서 하기: ' + await focusPhase(page));

  // 7) 멈춤 · 다시 열기 — 멈춘 그 화면 그대로
  await ptPause(page);
  check(await focusPhase(page) === 'paused', '일시정지가 안 됩니다');
  await noClassic(page, '멈춤');
  await ptGo(page, '계속');
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('focus').hidden);
  await page.clock.runFor(300);
  await noClassic(page, '다시 열기');
  await ptGo(page, '계속');
  await page.clock.runFor(300);
  await noClassic(page, '다시 열고 계속');

  // 8) ⋯ PT 끄기 → 혼자 화면 → ⋯ PT 코치 켜기 — 곧바로 지금 세트의 집중 화면(목록 화면을 거치지 않는다)
  await ptMenu(page, 'PT 끄기');
  await page.locator('#solo-stage').waitFor();
  await page.locator('#solo-stage .stage-more').click();
  await page.locator('dialog .menu-row', { hasText: 'PT 코치 켜기' }).click();
  await page.clock.runFor(300);
  await noClassic(page, 'PT를 다시 켬');

  // 9) 세트 건너뛰기 — 화면 · 코치 말 · 세트 고치기 칸의 번호가 같다(예전 목록 화면만 "1세트"였다)
  for (let i = 0; i < 6 && await focusPhase(page) !== 'count'; i += 1) {
    const phase = await focusPhase(page);
    if (phase === 'rest' || phase === 'ready' || phase === 'paused') await page.locator('#focus .focus-go').click();
    await page.clock.runFor(500);
  }
  check(await focusPhase(page) === 'count', '세트 준비로 안 갑니다: ' + await focusPhase(page));
  const line = async () => ((await focusText(page, '.focus-what')).match(/(\d+)세트 \/ (\d+)세트/) || []);
  const [, nowNo, total] = await line();
  check(Number(nowNo) === 2, '두 번째 세트 준비가 아닙니다: ' + (await line())[0]);
  await page.locator('#focus .focus-skip').click();
  await page.clock.runFor(500);
  const skipped = await line();
  check(Number(skipped[1]) === 3 && skipped[2] === total, '건너뛴 뒤 화면 번호: ' + skipped[0]);
  const said = await focusText(page, '#focus-say');
  check(said.includes('3세트'), '코치 말이 3세트가 아닙니다: ' + said);
  // 세트 띠 — 건너뛴 2세트는 흐리게 줄 그은 칸, 3세트가 지금
  check((await setChips(page)).states.split(' ').slice(0, 3).join(' ') === 'done skipped now', '건너뛴 뒤 세트 띠: ' + (await setChips(page)).states);
  await ptSetsEdit(page);
  const chips = await page.locator('#focus .pt-sets .pt-set-chip b').allTextContents();
  check(chips.some((text) => text.startsWith('3세트')) && !chips.some((text) => text.startsWith('2세트')), '세트 고치기 칸 번호: ' + chips.join(' / '));
  await page.locator('#focus .focus-fix', { hasText: '확인' }).click();

  // 10) 다른 운동으로 바꾸기(세트 준비) — 바꾼 뒤에도 집중 화면
  await page.locator('#focus .focus-menu').click();
  await page.locator('dialog .menu-row', { hasText: '다른 운동으로 바꾸기' }).click();
  await page.locator('dialog .swap-row').first().click();
  await page.clock.runFor(500);
  await noClassic(page, '바꾼 뒤');
  check((await focusText(page, '.focus-name-text')).trim() !== first, '바꾼 운동이 아닙니다');

  // 11) 아파서 멈춤 — 다음 운동은 "시작"을 누를 때까지 기다린다(예전에는 목록 화면의 "▶ 이 세트 시작"). 멈추면 일시정지 화면
  await ptMenu(page, '아픈 데가 있어요');
  if (await page.locator('dialog[open] .modal-close').count()) await page.locator('dialog[open] .modal-close').first().click();
  await page.clock.runFor(1500);
  check(await focusPhase(page) === 'ready', '아파서 멈춘 뒤: ' + await focusPhase(page));
  check(await goText(page) === '시작', '아파서 멈춘 뒤 버튼이: ' + await goText(page));
  await noClassic(page, '아파서 멈춤');
  await page.clock.runFor(30000);
  check(await focusPhase(page) === 'ready', '아파서 멈췄는데 저절로 시작했습니다: ' + await focusPhase(page));
  await ptPause(page);
  check(await page.evaluate(() => document.getElementById('focus').dataset.phase) === 'paused', '일시정지 화면이 아닙니다');
  await noClassic(page, '일시정지 화면');
  await both(page, shot, '4-paused');
  await ptGo(page, '계속');
  await page.clock.runFor(500);
  await noClassic(page, '계속 뒤');

  // 12) 남은 것을 건너뛰고 마지막 세트 — 마지막 세트도 집중 화면, 끝나면 마무리 스트레칭(그 화면이 따로 있다)
  let lastDone = false;
  for (let i = 0; i < 120 && await focusPhase(page) !== 'cool'; i += 1) {
    const phase = await focusPhase(page);
    await noClassic(page, '마지막까지 — ' + phase);
    if (phase === 'count') {
      if (await skipText(page) === '운동 끝내기') {
        await untilRep(page);
        await noClassic(page, '마지막 세트');
        await ptGo(page, '세트 완료');
        lastDone = true;
      } else await page.locator('#focus .focus-skip').click();
    } else if (phase === 'warm') {
      await page.locator('#focus .focus-skip').click();
    } else if (phase === 'rest' || phase === 'ready' || phase === 'paused') {
      await page.locator('#focus .focus-go').click();
    }
    await page.clock.runFor(500);
  }
  check(lastDone, '마지막 세트를 하지 못했습니다');
  await runUntil(page, 'cool', { maxMs: 20000, stepMs: 500 });
  await noClassic(page, '마무리 스트레칭', { cool: true });
  await page.locator('#screen .pt-cool-actions button', { hasText: '스트레칭 끝내기' }).click();
  await page.clock.runFor(500);
  if (await page.locator('dialog[open] .modal-close').count()) await page.locator('dialog[open] .modal-close').first().click();
  await page.clock.runFor(300);
  check(await page.evaluate(() => document.getElementById('focus').dataset.phase) === 'done', '다 끝냈는데: ' + await focusPhase(page));
  await noClassic(page, '다 끝냄');
  check(await goText(page) === '요약 보기', '다 끝낸 화면의 버튼이: ' + await goText(page));
  await shot('5-done');
}

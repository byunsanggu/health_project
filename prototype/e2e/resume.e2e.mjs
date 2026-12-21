// 홈 버튼을 눌렀다 돌아와도 하던 그대로 — "홈 눌렀다가 다시 들어가면 갯수 초기화되는데?"
//   폰에서 홈을 누르면 둘 중 하나다.
//   (A) 페이지가 살아 있다 — 화면이 숨었다가(visibilitychange · pagehide) 다시 보인다(pageshow · visibilitychange).
//   (B) 페이지가 꺼졌다가 처음부터 다시 열린다 — 아이폰 홈 화면 앱은 자주, 안드로이드는 메모리가 모자랄 때(page.reload).
//   하는 중인 것마다 숫자를 바꾸고 (A) · (B)를 지나도 같은 값인지 본다.
//   1) 적던 유산소(종목 · 분 · 강도)
//   2) 혼자 운동 화면의 무게 · 횟수(− / +로 바꾼 것, 치고 아직 칸을 안 떠난 것)
//   3) 쉬는 시간(+30초 포함) — 끝나는 시각 그대로 흐른다
//   4) 혼자 하는 버티기(플랭크) — 세던 초에서 잇는다
//   5) PT — 세던 세트 · 개수(다시 열리면 그 자리에서 멈춘 채 "▶ 계속", 누르면 그 개수부터), 건너뛴 워밍업은 다시 안 한다
//   6) PT 쉬는 시간(+30초) — 다시 열리면 멈춘 채, 휴식은 끝나는 시각대로 흐른다
//   7) 서킷 시간 안에 최대한 — 바퀴 · 못 채운 바퀴의 횟수(다시 열리면 멈춘 채, 계속을 누르면 그대로 잇는다)
import {
  begin, check, choosePt, doneSet, focusPhase, freshStorage, onboard, pickCircuitFormat, ptGo, ptMenu, restGuideOff,
  runUntil, setVisible, startWorkout, todayDetail,
} from './lib.mjs';

/** 시계를 지금 자리에 멈춘다 — 그다음부터는 runFor로 돌린 만큼만 흐른다(다시 열어도 멈춘 채) */
async function freeze(page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 10));
}

/** (A) 홈 → 다시 — 페이지는 살아 있다. ms만큼 다른 앱에 있다 온다 */
async function away(page, ms = 0) {
  await setVisible(page, false);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  if (ms) await page.clock.runFor(ms);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await setVisible(page, true);
  await page.clock.runFor(50);
}

/** (B) 홈 → 꺼짐 → 다시 열림. ms만큼 지나서 연다 */
async function killed(page, ms = 0) {
  if (ms) await page.clock.runFor(ms);
  await page.reload();
  await page.waitForFunction(() => document.readyState === 'complete' &&
    (document.getElementById('screen').childElementCount > 0 || !document.getElementById('focus').hidden));
  await page.clock.runFor(50);
}

const seconds = (text) => {
  const m = String(text || '').match(/(\d+):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const stage = (page) => page.evaluate(() => ({
  lift: document.querySelector('#solo-stage .stage-name')?.textContent || null,
  set: document.querySelector('#solo-stage .stage-set-label')?.textContent || null,
  kg: document.querySelector('#stage-in-weight')?.value ?? null,
  reps: document.querySelector('#stage-in-count')?.value ?? null,
}));
const cardio = (page) => page.evaluate(() => ({
  name: document.querySelector('.cardio-head b')?.textContent || null,
  minutes: document.querySelector('.cardio-minutes input')?.value ?? null,
  picked: [...document.querySelectorAll('.cardio-head ~ .chip-row .pick[aria-pressed="true"]')].map((b) => b.textContent),
}));
const focus = (page) => page.evaluate(() => {
  const f = document.getElementById('focus');
  return {
    phase: f.hidden ? null : f.dataset.phase, paused: f.dataset.paused,
    what: f.querySelector('.focus-what')?.textContent || null,
    num: (f.querySelector('#focus-num') || f.querySelector('#focus-rest-time'))?.textContent || null,
    go: f.querySelector('.focus-go')?.textContent || null,
  };
});

/** 편집 › 종목 추가에서 플랭크를 넣고 맨 앞으로 옮긴다(holds.e2e와 같다) */
async function plankFirst(page) {
  await todayDetail(page);
  await page.locator('#screen .add-lift-open').first().click();
  await page.locator('dialog input[type=search]').fill('플랭크');
  await page.locator('dialog .add-lift-row', { hasText: /^플랭크/ }).first().click();
  if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  const row = page.locator('.plan-row', { has: page.locator('.name', { hasText: /^플랭크/ }) }).first();
  await row.locator('.row-menu').click();
  await page.locator('dialog .menu-row', { hasText: /맨 앞으로|이것부터 하기/ }).click();
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await freeze(page);

  /* ── 1) 적던 유산소 ─────────────────────────────── */
  await todayDetail(page);
  await page.locator('.extras-toggle').click();
  await page.locator('.cardio-row:not(.blocked)').first().click();
  // 얼마나 — 숫자 한 칸(±는 5분 눈금): 처음 20분에서 − 한 번이면 15분("난 15분 하고 싶은데")
  check((await cardio(page)).minutes === '20', '유산소 처음 시간이 20분이 아닙니다: ' + JSON.stringify(await cardio(page)));
  await page.locator('.cardio-minutes .nudge', { hasText: '−' }).click();
  await page.locator('.cardio-head ~ .chip-row').first().locator('.pick').last().click();
  const cardioBefore = await cardio(page);
  check(cardioBefore.name && cardioBefore.minutes === '15' && cardioBefore.picked.length === 1, '유산소를 고르지 못했습니다: ' + JSON.stringify(cardioBefore));
  // 숫자를 직접 치면 아무 분이나 — 17분, 그다음 +는 5분 눈금(20분), −는 15분
  await page.locator('.cardio-minutes input').fill('17');
  await page.locator('.cardio-minutes input').evaluate((input) => input.blur());
  check((await cardio(page)).minutes === '17', '직접 친 17분이 안 남았습니다: ' + JSON.stringify(await cardio(page)));
  await page.locator('.cardio-minutes .nudge', { hasText: '+' }).click();
  check((await cardio(page)).minutes === '20', '17분에서 +가 20분이 아닙니다: ' + JSON.stringify(await cardio(page)));
  await page.locator('.cardio-minutes .nudge', { hasText: '−' }).click();
  check((await cardio(page)).minutes === '15', '20분에서 −가 15분이 아닙니다: ' + JSON.stringify(await cardio(page)));
  await away(page, 5000);
  check(same(await cardio(page), cardioBefore), '(A) 적던 유산소가 바뀌었습니다: ' + JSON.stringify(await cardio(page)));
  await killed(page, 5000);
  check(same(await cardio(page), cardioBefore), '(B) 다시 열었더니 적던 유산소가 사라졌습니다: ' + JSON.stringify(await cardio(page)));
  await page.locator('.cardio-head .demo-open', { hasText: '다른 종목' }).click();

  /* ── 2) 혼자 운동 화면 — − / +로 바꾼 무게 · 횟수, 치고 칸을 안 떠난 숫자 ───────── */
  await startWorkout(page);
  const first = await stage(page);
  await page.locator('#solo-stage .stage-tile').nth(1).locator('.pt-num-step').last().click();
  await page.locator('#solo-stage .stage-tile').nth(1).locator('.pt-num-step').last().click();
  await page.locator('#solo-stage .stage-tile').nth(0).locator('.pt-num-step').last().click();
  const stepped = await stage(page);
  check(Number(stepped.reps) === Number(first.reps) + 2 && Number(stepped.kg) > Number(first.kg), '− / +가 숫자를 바꾸지 않았습니다: ' + JSON.stringify([first, stepped]));
  await away(page, 5000);
  check(same(await stage(page), stepped), '(A) 바꾼 무게 · 횟수가 돌아갔습니다: ' + JSON.stringify(await stage(page)));
  await killed(page, 5000);
  check(same(await stage(page), stepped), '(B) 다시 열었더니 바꾼 무게 · 횟수가 돌아갔습니다: ' + JSON.stringify([stepped, await stage(page)]));
  // 치고 아직 칸을 떠나지 않은 숫자 — 떠나면서 넣는다
  for (const [label, typed, cycle] of [['(A)', '14', away], ['(B)', '15', killed]]) {
    await page.locator('#stage-in-count').click();
    await page.clock.runFor(50);
    await page.keyboard.type(typed);
    await cycle(page, 3000);
    const now = await stage(page);
    check(now.reps === typed && now.kg === stepped.kg && now.set === stepped.set, label + ' 치던 횟수가 사라졌습니다: ' + JSON.stringify(now));
  }

  /* ── 3) 쉬는 시간 — +30초까지, 끝나는 시각 그대로 ───────────── */
  await doneSet(page);
  await page.locator('#solo-stage .stage-adjust', { hasText: '+30초' }).click();
  const restSet = await stage(page);
  const restLeft = seconds(await page.locator('#rest-remaining').textContent());
  check(restLeft > 60, '쉬는 시간이 안 떴습니다');
  await away(page, 10000);
  check(seconds(await page.locator('#rest-remaining').textContent()) === restLeft - 10, '(A) 쉬는 시간이 끝나는 시각대로 흐르지 않았습니다: ' + await page.locator('#rest-remaining').textContent());
  await killed(page, 5000);
  check(await page.locator('#solo-stage .rest-now').count() === 1, '(B) 다시 열었더니 쉬는 시간이 사라졌습니다');
  check(seconds(await page.locator('#rest-remaining').textContent()) === restLeft - 15, '(B) 쉬는 시간이 끝나는 시각대로가 아닙니다: ' + await page.locator('#rest-remaining').textContent() + ' (처음 ' + restLeft + '초)');
  check((await stage(page)).set === restSet.set, '(B) 쉬고 나서 할 세트가 바뀌었습니다');
  await shot('1-rest-after-reload');
  // 다시 열린 휴식도 끝나면 그대로 다음 세트로
  await page.clock.runFor((restLeft - 15) * 1000 + 500);
  check(await page.locator('#solo-stage .rest-now').count() === 0 && await page.locator('.now-done').count() === 1, '다시 열린 휴식이 끝났는데 다음 세트로 안 넘어갑니다');

  /* ── 4) 혼자 하는 버티기 — 세던 초에서 잇는다 ─────────────── */
  await freshStorage(page, url);
  await page.clock.resume();
  await page.goto(url);
  await onboard(page, { level: '초보', sex: '여성' });
  await plankFirst(page);
  await startWorkout(page);
  await freeze(page);
  await page.locator('.hold-start').click();
  await page.clock.runFor(3000 + 7000 + 100);
  const holdLeft = await page.locator('#count-now').textContent();
  check(/^\d+초$/.test(holdLeft), '버티기를 세지 않습니다: ' + holdLeft);
  await away(page, 0);
  check(await page.locator('#count-now').textContent() === holdLeft, '(A) 버티던 초가 바뀌었습니다');
  await killed(page, 0);
  check(await page.locator('#count-now').textContent() === holdLeft, '(B) 다시 열었더니 버티던 초가 처음으로 돌아갔습니다: ' + await page.locator('#count-now').textContent().catch(() => '없음'));
  await page.clock.runFor(2000);
  check(Number((await page.locator('#count-now').textContent()).replace('초', '')) === Number(holdLeft.replace('초', '')) - 2, '(B) 다시 열린 버티기가 이어서 줄지 않습니다');
  await page.locator('#solo-stage .hold-stop').click();
  check((await stage(page)).reps === '9', '(B) 멈춘 자리(9초)가 칸에 안 들어갔습니다: ' + (await stage(page)).reps);

  /* ── 5) PT — 세던 세트 · 개수 ─────────────────────── */
  await freshStorage(page, url);
  await page.clock.resume();
  await page.goto(url);
  await onboard(page);
  await restGuideOff(page);
  await choosePt(page);
  await begin(page);
  for (let guard = 0; guard < 4; guard += 1) {
    const phase = await runUntil(page, ['prep', 'warm', 'count']);
    if (phase === 'count') break;
    await ptMenu(page, phase === 'prep' ? '몸 풀기 건너뛰기' : '워밍업 건너뛰기');
  }
  for (let i = 0; i < 80 && !(Number((await focus(page)).num) >= 3); i += 1) await page.clock.runFor(500);
  await freeze(page);
  const counting = await focus(page);
  check(counting.phase === 'count' && Number(counting.num) >= 3, 'PT가 세지 않습니다: ' + JSON.stringify(counting));
  // (A) 화면이 꺼지면 멈췄다가 돌아오면 그 개수부터 잇는다(원래 그렇다)
  await away(page, 5000);
  const back = await focus(page);
  check(back.phase === 'count' && back.paused === '0' && back.num === counting.num && back.what === counting.what, '(A) 돌아왔더니 세던 자리가 아닙니다: ' + JSON.stringify(back));
  // (B) 다시 열리면 그 세트 · 그 개수에서 멈춘 채
  const beforeKill = await focus(page);
  await killed(page, 0);
  const reopened = await focus(page);
  check(reopened.phase === 'count' && reopened.paused === '1', '(B) 다시 열었더니 멈춘 세기 화면이 아닙니다: ' + JSON.stringify(reopened));
  check(reopened.num === beforeKill.num && reopened.what === beforeKill.what, '(B) 세던 세트 · 개수가 바뀌었습니다: ' + JSON.stringify([beforeKill, reopened]));
  check((reopened.go || '').includes('계속'), '(B) "계속" 버튼이 없습니다: ' + reopened.go);
  await shot('2-pt-count-after-reload');
  // 계속 — 그 개수부터(처음부터 다시 세지 않는다). 건너뛴 워밍업도 다시 하지 않는다
  await ptGo(page, '계속');
  const counts = [];
  for (let i = 0; i < 20; i += 1) {
    await page.clock.runFor(500);
    const now = await focus(page);
    check(now.phase === 'count', '계속을 눌렀더니 세기가 아닙니다(워밍업부터?): ' + JSON.stringify(now));
    if (/^\d+$/.test(now.num || '')) counts.push(Number(now.num));
  }
  check(counts.length && Math.min(...counts) >= Number(beforeKill.num) && Math.max(...counts) > Number(beforeKill.num), '계속이 세던 개수부터가 아닙니다: ' + counts.join(','));

  /* ── 6) PT 쉬는 시간(+30초) ─────────────────────── */
  await ptGo(page, '세트 완료');
  await page.clock.runFor(100);
  check(await focusPhase(page) === 'rest', 'PT가 쉬지 않습니다');
  await page.locator('#focus .rest-more').click();
  const ptRest = await focus(page);
  const ptLeft = seconds(ptRest.num);
  await away(page, 10000);
  const ptBack = await focus(page);
  check(ptBack.phase === 'rest' && ptBack.paused === '0' && seconds(ptBack.num) === ptLeft - 10 && ptBack.what === ptRest.what, '(A) PT 휴식이 이어지지 않습니다: ' + JSON.stringify([ptRest, ptBack]));
  await killed(page, 5000);
  const ptReopened = await focus(page);
  check(ptReopened.phase === 'rest' && ptReopened.paused === '1' && (ptReopened.go || '').includes('계속'), '(B) 다시 열었더니 멈춘 휴식 화면이 아닙니다: ' + JSON.stringify(ptReopened));
  check(seconds(ptReopened.num) === ptLeft - 15 && ptReopened.what === ptRest.what, '(B) PT 휴식 · 다음 세트가 바뀌었습니다: ' + JSON.stringify([ptRest, ptReopened]));
  // 멈춰 있어도 휴식은 끝나는 시각대로 흐른다(화면이 꺼졌을 때와 같다)
  await page.clock.runFor(5000);
  check(seconds((await focus(page)).num) === ptLeft - 20, '(B) 다시 열린 휴식이 흐르지 않습니다');
  await ptGo(page, '계속');
  await page.clock.runFor(100);
  const ptGoing = await focus(page);
  check(ptGoing.phase === 'rest' && ptGoing.paused === '0', '계속을 눌렀더니 휴식이 이어지지 않습니다: ' + JSON.stringify(ptGoing));

  /* ── 7) 서킷 — 시간 안에 최대한의 바퀴 · 못 채운 바퀴의 횟수 ─────────── */
  await freshStorage(page, url);
  await page.clock.resume();
  await page.goto(url);
  await onboard(page, { days: 4 });
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await pickCircuitFormat(page, '시간 안에 최대한');
  const minutes = Number(((await page.locator('.circuit-format').textContent()) || '').match(/(\d+)분/)[1]);
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  const cphase = () => page.evaluate(() => document.getElementById('focus').dataset.phase);
  for (let guard = 0; guard < 6 && await cphase() !== 'circuit-ready'; guard += 1) {
    await page.waitForSelector('#focus[data-phase="circuit-ready"], #focus[data-phase="circuit-strength"], #focus[data-phase="circuit-setup"], #focus[data-phase="circuit-practice"]');
    const now = await cphase();
    if (now === 'circuit-strength') await page.locator('.circuit-skip').click();
    else if (now === 'circuit-setup') await page.locator('.circuit-setup-done').click();
    else if (now === 'circuit-practice') await page.locator('.circuit-practice-skip').click();
  }
  await page.locator('.circuit-go-now').click();
  await page.waitForSelector('#focus[data-phase="circuit-main"]');
  await page.locator('.circuit-round').click();
  await page.locator('.circuit-round').click();
  await page.clock.fastForward((minutes * 60 - 100) * 1000);
  await page.clock.runFor(500);
  for (let i = 0; i < 3; i += 1) await page.locator('.circuit-reps-more').click();
  await freeze(page);
  const circuit = () => page.evaluate(() => {
    const f = document.getElementById('focus');
    return {
      phase: f.dataset.phase, paused: f.dataset.paused, rounds: f.querySelector('.focus-badge .focus-num, .focus-badge b')?.textContent || null,
      reps: f.querySelector('.circuit-reps-num')?.textContent || null, clock: f.querySelector('#circuit-clock')?.textContent || null,
    };
  });
  const amrap = await circuit();
  check(amrap.rounds === '2' && amrap.reps === '3', '서킷 바퀴 · 횟수를 못 셌습니다: ' + JSON.stringify(amrap));
  await away(page, 0);
  check(same(await circuit(), amrap), '(A) 서킷 바퀴 · 횟수가 바뀌었습니다: ' + JSON.stringify(await circuit()));
  await killed(page, 5000);
  const creopened = await circuit();
  check(creopened.phase === 'circuit-main' && creopened.paused === '1', '(B) 다시 연 서킷이 멈춘 채가 아닙니다(다시 켜면 멈춘 채로 — resumeCircuitAfterLoad): ' + JSON.stringify(creopened));
  check(creopened.rounds === amrap.rounds && creopened.reps === amrap.reps, '(B) 서킷 바퀴 · 횟수가 바뀌었습니다: ' + JSON.stringify([amrap, creopened]));
  await shot('3-circuit-after-reload');
  await page.locator('#focus .focus-go', { hasText: '계속' }).click();
  await page.clock.runFor(100);
  const cgoing = await circuit();
  check(cgoing.paused === '0' && cgoing.rounds === amrap.rounds && cgoing.reps === amrap.reps, '계속을 눌렀더니 서킷 바퀴 · 횟수가 바뀌었습니다: ' + JSON.stringify(cgoing));

  // 360×640에서도 가로로 밀리지 않는다(멈춘 PT · 서킷 화면은 기존 화면 그대로)
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(100);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), '360px에서 옆으로 스크롤됩니다');
  await page.setViewportSize({ width: 390, height: 844 });
}

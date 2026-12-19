// 두 번째 점검의 결정들 — 처음 온 초보(여성 · 3일 · 다이어트 · 로그인, 가짜 서버)가 보는 것.
//   · 기록 탭에 리그 참여 카드가 없다(내 선수 카드만). 참여는 내 정보 › 코치 · 알림의 조용한 한 줄 "주간 리그 참여하기"
//   · 첫날 운동에 상급 복근 동작(앱 휠 롤아웃 · 행잉 레그레이즈)이 없다
//   · 오늘 화면 — 운동 그림 바로 아래 안내 글, 그다음 "＋ 운동 추가"(붙어 있지 않다)
//   · 헬스장 유형 칩 "기능성 운동 박스"(실제 단체 · 상표 이름 없이)
//   · 혼자 운동의 "‹ 목록"은 PT와 같은 운동 안의 목록 창(＋ 운동 추가 · 맨 아래 "오늘 화면으로 나가기") — 하던 운동 그대로
//   · 바꾸기 창의 "앞으로도 이걸로" — "메인" 대신 내 정보와 같은 "먼저 하는 큰 운동"
import { join } from 'node:path';
import { check, doneSet, elementShot, gymTab, onboard, stageMenu, startWorkout, tab } from './lib.mjs';
import { fakeServer } from './league.e2e.mjs';

const SERVER = 'https://league-test.supabase.co';
const ME = '11111111-2222-4333-8444-555555555555';
const KEY = 'volume-coach.proto.state';
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

export default async function ({ page, url, out, shot }) {
  await page.clock.install({ time: new Date('2026-12-16T10:00:00+09:00') }); // 수
  const server = fakeServer();
  await page.route(SERVER + '/**', server.handle);

  /** 같은 장면을 390 밝게 · 390 어둡게 · 360으로 — selector를 주면 그것만 */
  const three = async (name, selector) => {
    const take = async (suffix) => {
      if (selector) await elementShot(page.locator(selector).first(), join(out, `decisions2-${name}-${suffix}.png`));
      else await shot(`${name}-${suffix}`);
    };
    await page.waitForTimeout(150);
    await take('390');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(120);
    await take('390-dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(150);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    check(wide <= 360, `360px에서 ${name} 가로 ${wide}px`);
    await take('360');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
  };

  await page.goto(url);
  await onboard(page, { level: '초보', sex: '여성', days: 3, goal: 'cut' });
  // 로그인한 사람 — 리그에 참여할 수 있는 앱이다(서버 있음)
  await page.evaluate(({ server, me }) => {
    localStorage.setItem('volume-coach.remote', JSON.stringify({
      url: server, anonKey: 'sb_publishable_league_test_key', accessToken: 'test-access', refreshToken: 'test-refresh', userId: me, ownerId: me,
    }));
  }, { server: SERVER, me: ME });
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');

  // ── 1. 첫날 — 상급 복근 동작이 없다. 운동 그림 → 안내 글 → "＋ 운동 추가" 차례, 붙어 있지 않다
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  check(stored.lifter && stored.lifter.level === 'beginner', '초보로 짜지 않았습니다: ' + JSON.stringify(stored.lifter));
  const program = stored.program.templates.map((template) => template.slots.flatMap((slot) => [slot.exerciseId, slot.alternate && slot.alternate.exerciseId].filter(Boolean)));
  check(!program.flat().some((id) => id === 'ab-wheel-rollout' || id === 'hanging-leg-raise'), '초보 과정에 상급 복근 동작: ' + JSON.stringify(program));
  const names = await page.locator('#screen .simple-row').allTextContents();
  check(names.length >= 4 && !names.some((name) => /앱 휠 롤아웃|행잉 레그레이즈/.test(name)), '첫날 오늘 화면: ' + names.join(' / '));
  const order = await page.evaluate(() => {
    const strip = document.querySelector('#screen .today-strip');
    const hint = document.querySelector('#screen .first-hint');
    const add = document.querySelector('#screen > .add-lift-open');
    if (!strip || !hint || !add) return null;
    const after = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      stripThenHint: after(strip, hint), hintThenAdd: after(hint, add),
      gapAbove: hint.getBoundingClientRect().top - strip.getBoundingClientRect().bottom,
      gapBelow: add.getBoundingClientRect().top - hint.getBoundingClientRect().bottom,
    };
  });
  check(order && order.stripThenHint && order.hintThenAdd, '오늘 화면 차례가 그림 → 안내 → 운동 추가가 아닙니다: ' + JSON.stringify(order));
  check(order.gapAbove <= 12 && order.gapBelow >= 8, '안내 글 · 운동 추가 사이 여백: ' + JSON.stringify(order));
  await three('1-beginner-day1');
  await three('1b-today-add-row', '#screen > .add-lift-open');

  // ── 2. 기록 탭 — 처음 온 사람에게 리그 참여 카드가 없다(사다리 둘을 첫날부터 같이 두지 않는다)
  await tab(page, '기록');
  await page.locator('.season-card').waitFor();
  check(await page.locator('#screen .league-card').count() === 0, '처음 온 사람의 기록 탭에 리그 카드가 있습니다');
  check(!server.calls.some(([name]) => name === 'league_join'), '참여 전에 리그 함수를 불렀습니다');
  await three('2-record-new-beginner');

  // ── 3. 내 정보 › 코치 · 알림 — "주간 리그 참여하기" 한 줄(리그 그만두기가 있던 곳). 누르면 참여 창(동의부터)
  await tab(page, '내 정보');
  const joinRow = page.locator('.coach-settings .league-join-row');
  await joinRow.waitFor();
  check((await text(page, '.coach-settings .league-join-row b')) === '주간 리그 참여하기', '내 정보의 참여 줄: ' + await text(page, '.coach-settings .league-join-row'));
  check(await page.locator('.coach-settings .league-leave').count() === 0, '참여 전인데 그만두기 줄이 있습니다');
  await joinRow.scrollIntoViewIfNeeded();
  await three('3-me-league-row', '.coach-settings .league-join-row');
  await joinRow.click();
  await page.locator('dialog[open] .league-join-sheet .league-consent').waitFor();
  await page.locator('dialog[open] .league-cancel').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // ── 4. 헬스장 유형 칩 — "기능성 운동 박스"
  await gymTab(page);
  await page.locator('.gym-here').getByRole('button', { name: '기구 고치기' }).click();
  const chips = await page.locator('dialog[open] .chip-row .pick').allTextContents();
  check(chips.includes('기능성 운동 박스'), '유형 칩: ' + chips.join(', '));
  check(!chips.some((chip) => /크로스핏/.test(chip)), '유형 칩에 크로스핏: ' + chips.join(', '));
  await page.locator('dialog[open] .chip-row .pick', { hasText: '기능성 운동 박스' }).scrollIntoViewIfNeeded();
  await three('4-gym-chip', 'dialog[open] .chip-row');
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // ── 5. 혼자 운동 "‹ 목록" — 운동 안의 목록 창(PT와 같다). 하던 운동 · 휴식은 그대로
  await tab(page, '오늘');
  await startWorkout(page);
  const first = await text(page, '#solo-stage .stage-name');
  await doneSet(page);
  await page.locator('#solo-stage #rest-remaining').waitFor();
  // 바꾸기 창의 "앞으로도 이걸로" — 먼저 하는 큰 운동 자리면 그 말로("메인" 없이)
  await stageMenu(page, '다른 운동으로 바꾸기');
  const forever = page.locator('dialog[open] .swap-forever');
  if (await forever.count()) {
    const hint = await text(page, 'dialog[open] .swap-forever .plan-sets');
    check(!/메인/.test(hint), '앞으로도 이걸로에 메인: ' + hint);
  }
  check(!/메인/.test(await text(page, 'dialog[open]')), '바꾸기 창에 메인이라는 말: ' + await text(page, 'dialog[open]'));
  await page.locator('dialog[open] .modal-close').first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  await page.locator('#solo-stage .stage-back').click();
  const sheet = page.locator('dialog[open] .focus-list');
  await sheet.waitFor();
  check(await page.locator('#solo-stage').isVisible(), '"‹ 목록"을 눌렀는데 운동 화면을 떠났습니다');
  const rows = await page.locator('dialog[open] .focus-list-row').allTextContents();
  check(rows.length >= 4 && /지금/.test(rows[0]) && rows[0].includes(first), '목록 창 줄: ' + rows.join(' / '));
  check(await page.locator('dialog[open] .focus-list-add .add-lift-open').count() === 1, '목록 창에 ＋ 운동 추가가 없습니다');
  check((await text(page, 'dialog[open] .focus-list-leave')) === '오늘 화면으로 나가기', '목록 창 맨 아래 나가는 길이 없습니다');
  await three('5-solo-list-sheet', 'dialog[open]');
  // 닫으면 하던 그대로 — 같은 운동, 휴식도 그대로 간다
  await page.locator('dialog[open] .modal-close').first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check((await text(page, '#solo-stage .stage-name')) === first && await page.locator('#solo-stage #rest-remaining').count() === 1, '목록 창을 닫았더니 운동 · 휴식이 바뀌었습니다');
  // 남은 운동을 누르면 그 운동으로
  await page.locator('#solo-stage .stage-back').click();
  const second = page.locator('dialog[open] .focus-list-row').nth(1);
  const secondName = (await second.locator('.name').textContent()).trim();
  await second.click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check((await text(page, '#solo-stage .stage-name')) === secondName, '목록에서 고른 운동으로 가지 않았습니다: ' + await text(page, '#solo-stage .stage-name'));
  // 오늘 화면으로 나가기 — 끝낸 세트는 남고, 오늘 화면에서 이어서 한다
  await page.locator('#solo-stage .stage-back').click();
  await page.locator('dialog[open] .focus-list-leave').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]') && !document.getElementById('solo-stage'));
  await page.waitForSelector('#screen .start-cta');
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  const today = saved.sessions.find((item) => item.date === '2026-12-16' && !item.deleted);
  check(today && today.sets.some((set) => !set.warmup && set.reps > 0), '나갔더니 끝낸 세트가 없어졌습니다');
  check(/이어서/.test(await text(page, '#screen .start-cta')), '오늘 화면에 이어서 하기가 없습니다: ' + await text(page, '#screen .start-cta'));
}

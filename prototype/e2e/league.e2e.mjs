// 주간 리그 — 서버(Supabase)는 page.route로 가짜로 답한다(gymlink가 카카오를 가짜로 주는 것과 같은 방법).
//   · 참여 안 한 사람은 기록 탭에서 시즌(내 선수) 카드를 그대로 본다. 처음 온 사람에게는 리그 참여 카드도 없다(사다리 둘을
//     첫날부터 같이 두지 않는다 — 두 주 연속 약속을 지켜 권할 때가 된 뒤에만. leagueinvite.e2e.mjs). 그 전에는
//     내 정보 › 코치 · 알림의 조용한 한 줄 "주간 리그 참여하기"가 참여하는 곳이다
//   · 참여 — 리그 동의(무엇이 · 누구에게 보이고 · 그만두면 지운다) → 별명 → 15명 조 카드(시즌 카드는 사라진다)
//   · 운동하면 점수가 오르고, 운동 끝 창 · 오늘 끝 카드에 "리그 +N점 · 15명 중 M위" 한 줄. 올라가는 것은 넷뿐
//   · 월요일 결과 한 장 — 오름 · 그대로 · 내려갈 자리지만 내려가지 않는 주
//   · 내 정보 › 리그 그만두기 — 서버 줄을 지우고 동의도 거두고, 시즌 카드가 돌아온다
import { join } from 'node:path';
import { begin, check, elementShot, onboard, tab } from './lib.mjs';

const SERVER = 'https://league-test.supabase.co';
const ME = '11111111-2222-4333-8444-555555555555';
const KEY = 'volume-coach.proto.state';

/** 같은 조 다른 사람 열넷 — 별명 · 점수 · 약속(✓)뿐이다 */
const OTHERS = [
  ['꾸준한바벨', 420, true], ['새벽러너', 380, true], ['묵묵한덤벨', 350, true], ['저녁리프터', 300, true],
  ['단단한스쿼트', 260, false], ['차분한벤치', 220, true], ['느긋한데드', 180, false], ['조용한케틀벨', 150, false],
  ['성실한러너', 120, false], ['한결같은중량', 90, false], ['부지런한바벨', 60, false], ['담담한덤벨', 40, false],
  ['새벽헬린이', 20, false], ['저녁트레이니', 0, false],
];

/** 가짜 서버 — 리그 함수는 실제 SQL과 같은 꼴로 답하고, 나머지(동기화 · 헬스장)는 비어 있다고 답한다 */
export function fakeServer() {
  const server = {
    member: null, // { nickname, step, gold, silver, bronze, joinedAt }
    weeks: {}, // week → { points, kept, protected }
    lastResult: null,
    calls: [], // [name, body]
  };
  server.handle = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postData() ? JSON.parse(request.postData()) : null;
    const reply = (status, payload) => route.fulfill({
      status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: payload === undefined ? '' : JSON.stringify(payload),
    });
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: {
        'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
      } });
    }
    const rpc = url.pathname.startsWith('/rest/v1/rpc/') ? url.pathname.slice('/rest/v1/rpc/'.length) : null;
    if (rpc && rpc.startsWith('league_')) server.calls.push([rpc, body]);
    if (rpc === 'league_join') {
      server.member = server.member || { step: 0, gold: 0, silver: 0, bronze: 0, joinedAt: new Date().toISOString() };
      server.member.nickname = body.name;
      return reply(200, { ok: true, nickname: body.name, step: server.member.step, week: null });
    }
    if (rpc === 'league_me') {
      if (!server.member) return reply(200, { joined: false });
      return reply(200, { joined: true, ...server.member, placed: true, lastResult: server.lastResult });
    }
    if (rpc === 'league_put_week') {
      if (!server.member) return reply(200, false);
      server.weeks[body.week] = { points: body.week_points, kept: body.kept, protected: body.is_protected };
      return reply(200, true);
    }
    if (rpc === 'league_my_week') {
      if (!server.member) return reply(200, []);
      const mine = server.weeks[body.week] || { points: 0, kept: false };
      // 같은 점수면 남이 먼저 닿았다(내가 방금 올렸다) — 실제 순서(points desc, updated_at asc)와 같은 결과
      const rows = OTHERS.map(([nickname, points, kept]) => ({ nickname, points, promise_kept: kept, is_me: false }));
      const at = rows.filter((row) => row.points >= mine.points).length;
      rows.splice(at, 0, { nickname: server.member.nickname, points: mine.points, promise_kept: mine.kept, is_me: true });
      return reply(200, rows.map((row, i) => ({ rank: i + 1, ...row })));
    }
    if (rpc === 'league_leave') {
      server.member = null;
      server.weeks = {};
      server.lastResult = null;
      return reply(200, null);
    }
    if (url.pathname === '/auth/v1/user') return reply(200, { id: ME, email: 'lifter@example.com' });
    if (url.pathname.startsWith('/rest/v1/records') || url.pathname.startsWith('/rest/v1/settings')) {
      return reply(request.method() === 'GET' ? 200 : 201, request.method() === 'GET' ? [] : undefined);
    }
    return reply(200, null);
  };
  return server;
}

export default async function ({ page, url, out, shot }) {
  await page.clock.install({ time: new Date('2026-12-08T09:00:00+09:00') }); // 화
  const server = fakeServer();
  await page.route(SERVER + '/**', server.handle);
  // 밖으로 나가는 요청 중 리그 함수 몸통을 따로 본다 — 올라가는 것은 넷뿐이어야 한다
  const leagueBodies = [];
  page.on('request', (req) => {
    if (req.url().startsWith(SERVER + '/rest/v1/rpc/league_')) leagueBodies.push(req.postData() || '');
  });

  // 같은 장면을 390 밝게 · 390 어둡게 · 360으로 — 카드 하나면 그 카드만, 아니면 화면 그대로
  const shots = async (name, selector) => {
    const take = async (suffix) => {
      if (selector) {
        // 카드가 화면보다 길면 아래 탭 막대에 가린다 — 그 폭 그대로 화면만 길게 해서 카드 전체를 찍는다
        const size = page.viewportSize();
        await page.setViewportSize({ width: size.width, height: 2200 });
        await page.waitForTimeout(150);
        await elementShot(page.locator(selector).first(), join(out, `league-${name}-${suffix}.png`));
        await page.setViewportSize(size);
      } else {
        await shot(`${name}-${suffix}`);
      }
    };
    await page.waitForTimeout(200);
    await take('390');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(150);
    await take('390-dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(200);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    check(wide <= 360, `360px에서 ${name} 화면 가로 ${wide}px`);
    await take('360');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
  };

  await page.goto(url);
  await onboard(page, { days: 3 });

  // ── 1. 서버 없는 앱 — 시즌 카드 그대로, 리그 카드는 없다(참여할 수 없고, 아직 권할 때도 아니다). 내 정보에도 리그 줄이 없다
  await tab(page, '기록');
  await page.locator('.season-card').waitFor();
  check(await page.locator('#screen .league-card').count() === 0, '서버 없는 앱 · 처음 온 사람의 기록 탭에 리그 카드가 있습니다');
  check(await page.locator('.league-table, .league-row').count() === 0, '서버가 없는데 조 표가 있습니다(가짜 상대)');
  await tab(page, '내 정보');
  check(await page.locator('.league-join-row, .league-leave').count() === 0, '서버 없는 앱의 내 정보에 리그 줄이 있습니다');
  check(server.calls.length === 0, '참여 전에 리그 함수를 불렀습니다');

  // ── 2. 로그인한 사람(가짜 서버) — 아직 참여 전 · 처음 온 사람: 기록 탭은 시즌 카드뿐, 참여는 내 정보 › 코치 · 알림의 한 줄
  await page.evaluate(({ server, me }) => {
    localStorage.setItem('volume-coach.remote', JSON.stringify({
      url: server, anonKey: 'sb_publishable_league_test_key', accessToken: 'test-access', refreshToken: 'test-refresh',
      userId: me, ownerId: me, email: 'lifter@example.com',
    }));
  }, { server: SERVER, me: ME });
  await page.reload();
  await tab(page, '기록');
  await page.locator('.season-card').waitFor();
  check(await page.locator('#screen .league-card').count() === 0, '처음 온 사람의 기록 탭에 리그 참여 카드가 있습니다(사다리 둘)');
  check(await page.locator('.league-row').count() === 0, '참여 전에 조 표가 있습니다');
  await tab(page, '내 정보');
  const joinButton = page.locator('.coach-settings .league-join-row');
  check((await joinButton.locator('b').textContent()).trim() === '주간 리그 참여하기', '내 정보 참여 줄: ' + await joinButton.textContent());
  await shots('0-join-row', '.coach-settings .league-join-row');

  // ── 3. 참여 — 리그 동의 → 별명
  await joinButton.click();
  const sheet = page.locator('dialog[open] .league-join-sheet');
  await sheet.waitFor();
  const terms = await sheet.locator('.league-consent').innerText();
  for (const part of ['별명 · 주간 점수 · 약속을 지켰는지 표시만', '같은 조의 참가자', '그만두면 리그 기록을 지웁니다', '운동 기록 자체는 보내지 않습니다']) {
    check(terms.includes(part), '리그 동의에 빠진 말: ' + part + ' / ' + terms);
  }
  check(/보이는 사람/.test(terms), '동의에 "보이는 사람" 줄이 없습니다');
  await shots('1-join-consent');
  await sheet.locator('.league-agree').click();
  await page.locator('dialog[open] .league-go').waitFor();
  let store = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  check(store.settings.consent.includes('league'), '동의하고 계속을 눌렀는데 리그 동의가 없습니다');
  check(store.settings.consentRecord.version === '2026-12-08', '리그 동의 판: ' + store.settings.consentRecord.version);
  // 별명 규칙은 친구와 같다 — 운영자 사칭은 입력칸 아래에서 한국어로 막는다
  await page.locator('dialog[open] .text-input').fill('관리자');
  await page.locator('dialog[open] .league-go').click();
  check((await page.locator('dialog[open] .notice').textContent()).includes('운영자'), '사칭 별명을 막지 않았습니다');
  check(!server.calls.some(([name]) => name === 'league_join'), '막힌 별명으로 서버를 불렀습니다');
  await page.locator('dialog[open] .text-input').fill('새벽리프터');
  await shots('2-join-name');
  await page.locator('dialog[open] .league-go').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  // 참여하면 내 정보의 줄은 그만두기로 바뀐다
  check(await page.locator('.coach-settings .league-join-row').count() === 0 && await page.locator('.coach-settings .league-leave').count() === 1, '참여했는데 내 정보 줄이 그만두기로 바뀌지 않았습니다');
  await tab(page, '기록');

  // ── 4. 15명 조 카드 — 시즌 카드는 없다
  const card = page.locator('.league-card:not(.is-empty)');
  await card.locator('.league-row').nth(14).waitFor();
  check(await page.locator('.season-card').count() === 0, '참여했는데 시즌 카드가 남아 있습니다');
  check(await card.locator('.league-row').count() === 15, '조가 15명이 아닙니다: ' + await card.locator('.league-row').count());
  check((await card.locator('.league-stage').textContent()) === '동네 대회 · 브론즈', '단계: ' + await card.locator('.league-stage').textContent());
  const rankBefore = (await card.locator('.league-rank b').textContent()).trim();
  check(rankBefore === '15명 중 15위', '참여 직후 순위: ' + rankBefore);
  // 처음 참여한 주는 내려가지 않는 주 — 내려가는 자리여도 그렇다고 말한다
  check((await card.locator('.league-zone').textContent()) === '11위부터 내려갑니다 · 이번 주는 내려가지 않는 주입니다', '내 자리 한 줄: ' + await card.locator('.league-zone').textContent());
  check((await card.locator('.league-days').textContent()) === '이번 주 끝까지 5일', '남은 날: ' + await card.locator('.league-days').textContent());
  check(await card.locator('.league-row.is-up').count() === 3 && await card.locator('.league-row.is-down').count() === 5, '오르는 · 내려가는 자리 표시');
  check((await card.locator('.league-row.is-me .league-name').textContent()).includes('새벽리프터'), '내 줄이 없습니다');
  check(await card.locator('.league-kept', { hasText: '✓' }).count() === 5, '약속(✓) 표시 수');
  check((await card.locator('.league-part-name').allTextContents()).join(' · ') === '약속 · 세트 · 늘어난 세트', '점수 내역');
  check((await card.locator('.league-medals').textContent()) === '메달 · 금 0 · 은 0 · 동 0', '메달: ' + await card.locator('.league-medals').textContent());
  const totalBefore = Number((await card.locator('.league-total').textContent()).match(/(\d+)점/)[1]);
  check(totalBefore === 0, '운동 전 점수: ' + totalBefore);
  await shots('3-card', '.league-card');

  // 올라간 것은 주 · 점수 · 약속 · 내려가지 않는 주 넷뿐이다(참여한 주는 내려가지 않는 주)
  const firstPut = server.calls.filter(([name]) => name === 'league_put_week').pop();
  check(firstPut && Object.keys(firstPut[1]).sort().join(',') === 'is_protected,kept,week,week_points', '점수 올리기에 실린 칸: ' + JSON.stringify(firstPut));
  check(firstPut[1].week === '2026-12-07' && firstPut[1].is_protected === true, '참여한 주: ' + JSON.stringify(firstPut[1]));

  // ── 5. 운동 한 번 → 점수가 오르고, 운동 끝 창 · 오늘 끝 카드에 리그 한 줄
  await tab(page, '오늘');
  check(await page.locator('#screen .league-card, #screen .league-done-line').count() === 0, '운동 전 오늘 화면에 리그 카드가 있습니다');
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  await page.locator('.now-done').or(page.getByRole('button', { name: /^1세트 완료/ })).first().click();
  await page.goBack({ waitUntil: 'commit' }).catch(() => null);
  await page.waitForSelector('.start-cta');
  await page.locator('#screen button', { hasText: /세트 요약$/ }).click();
  const summaryLine = (await page.locator('dialog[open] .league-done-line').textContent()).trim();
  check(/^리그 \+\d+점 · 15명 중 \d+위$/.test(summaryLine), '운동 끝 창의 리그 한 줄: ' + summaryLine);
  check(await page.locator('dialog[open] .season-card').count() === 0, '참여했는데 운동 끝 창에 시즌 카드가 있습니다');
  await page.locator('dialog[open] button', { hasText: '오늘 마치기' }).click();
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(150);
  }
  const doneLine = page.locator('.done-card .league-done-line');
  await doneLine.waitFor();
  const doneText = (await doneLine.textContent()).trim();
  const gained = Number(doneText.match(/\+(\d+)점/)[1]);
  check(gained > 100, '오늘 오른 리그 점수: ' + doneText);
  check(/ · 15명 중 \d+위$/.test(doneText) && !doneText.endsWith('15명 중 15위'), '오늘 끝 카드의 순위: ' + doneText);
  await shots('4-done-line', '.done-card');

  // 점수 올리기는 8초 미뤄 한 번 — 오른 점수가 그대로 올라간다
  await page.clock.fastForward(9000);
  await page.waitForFunction(() => true);
  for (let i = 0; i < 40 && !server.calls.some(([name, body]) => name === 'league_put_week' && body.week_points > 0); i += 1) await page.waitForTimeout(100);
  const put = server.calls.filter(([name]) => name === 'league_put_week').pop()[1];
  check(put.week_points === gained, `올라간 점수 ${put.week_points} · 오늘 오른 점수 ${gained}`);
  for (const text of leagueBodies) check(!/exercise|weight|reps|rir|pain|kg/i.test(text), '리그 요청에 운동 기록이 실렸습니다: ' + text);

  await tab(page, '기록');
  const after = page.locator('.league-card:not(.is-empty)');
  await after.waitFor();
  const totalAfter = Number((await after.locator('.league-total').textContent()).match(/(\d+)점/)[1]);
  check(totalAfter === gained, `카드 점수 ${totalAfter} · 오늘 오른 점수 ${gained}`);
  const rankAfter = Number((await after.locator('.league-rank b').textContent()).match(/(\d+)위/)[1]);
  check(rankAfter < 15, '운동했는데 순위가 그대로입니다: ' + rankAfter);
  check(Number((await after.locator('[data-part="sets"] .league-part-points').textContent()).match(/\d+/)[0]) > 0, '세트 점수가 없습니다');

  // ── 6. 월요일 결과 — 오름 · 그대로 · 내려갈 자리지만 내려가지 않는 주(같은 월요일에 서버 답만 바꿔 다시 연다)
  await page.clock.setSystemTime(new Date('2026-12-14T09:00:00+09:00'));
  // 다시 열면 받아 둔 결과가 먼저 그려지고, 서버에서 새로 받으면 바뀐다 — 서버를 부른 뒤를 본다
  const monday = async (result, step, medals) => {
    server.lastResult = result;
    Object.assign(server.member, { step, gold: 0, silver: 0, bronze: 0 }, medals || {});
    const asked = server.calls.filter(([name]) => name === 'league_my_week').length;
    await page.reload();
    await tab(page, '기록');
    for (let i = 0; i < 60 && server.calls.filter(([name]) => name === 'league_my_week').length === asked; i += 1) await page.waitForTimeout(100);
    await page.waitForTimeout(150);
    await page.locator('.league-result').waitFor();
    return (await page.locator('.league-result-title').textContent()).trim();
  };
  let title = await monday({ week: '2026-12-07', stepBefore: 6, stepAfter: 7, rank: 2, groupSize: 15, medal: 'silver', held: null }, 7, { silver: 1 });
  check(title === '지난주 2위 · 은메달 · 전국 대회 실버로 올라갑니다', '오른 주 결과: ' + title);
  check((await page.locator('.league-card:not(.is-empty) .league-stage').textContent()) === '전국 대회 · 실버', '오른 뒤 단계');
  check((await page.locator('.league-medals').textContent()) === '메달 · 금 0 · 은 1 · 동 0', '메달이 쌓이지 않았습니다');
  await shots('5-monday-up', '.league-result');
  await shots('5-monday-up-screen');

  title = await monday({ week: '2026-12-07', stepBefore: 7, stepAfter: 7, rank: 6, groupSize: 15, medal: null, held: null }, 7);
  check(title === '지난주 6위 · 그대로 전국 대회 · 실버입니다', '그대로인 주 결과: ' + title);
  await shots('6-monday-stay', '.league-result');

  title = await monday({ week: '2026-12-07', stepBefore: 7, stepAfter: 7, rank: 13, groupSize: 15, medal: null, held: 'protected' }, 7);
  check(title === '지난주 13위 · 내려가지 않는 주라 그대로 전국 대회 · 실버입니다', '내려가지 않는 주 결과: ' + title);
  check((await page.locator('.league-result-sub').textContent()).includes('아픈 주'), '내려가지 않는 주 설명: ' + await page.locator('.league-result-sub').textContent());
  await shots('7-monday-protected', '.league-result');

  // 확인하면 그 주 결과는 다시 안 뜬다
  await page.locator('.league-result-ok').click();
  check(await page.locator('.league-result').count() === 0, '확인을 눌렀는데 결과 카드가 남았습니다');
  await page.reload();
  await tab(page, '기록');
  await page.locator('.league-card:not(.is-empty) .league-row').first().waitFor();
  check(await page.locator('.league-result').count() === 0, '확인한 결과가 다시 떴습니다');
  // 결과 카드 · 리그 카드는 오늘 화면에 띄우지 않는다
  await tab(page, '오늘');
  check(await page.locator('#screen .league-result, #screen .league-card').count() === 0, '오늘 화면에 리그 카드가 있습니다');

  // ── 7. 내 정보 › 리그 그만두기 — 서버 줄을 지우고 동의도 거둔다. 시즌 카드가 돌아온다
  await tab(page, '내 정보');
  await page.locator('.league-leave').click();
  await page.locator('dialog[open] .league-leave-go').waitFor();
  check((await page.locator('dialog[open]').textContent()).includes('리그 기록(별명 · 점수 · 단계 · 메달)을 지웁니다'), '그만두기 창 안내');
  await page.locator('dialog[open] .league-leave-go').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(server.calls.some(([name]) => name === 'league_leave') && server.member === null, '서버의 리그 줄을 지우지 않았습니다');
  store = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  check(!store.settings.consent.includes('league') && !store.settings.league, '그만뒀는데 리그 동의 · 상태가 남았습니다: ' + JSON.stringify(store.settings.league));
  check(await page.locator('.league-leave').count() === 0, '그만뒀는데 내 정보에 그만두기 줄이 남았습니다');
  check(await page.locator('.coach-settings .league-join-row').count() === 1, '그만둔 뒤 내 정보에 참여하는 줄이 없습니다');
  await tab(page, '기록');
  await page.locator('.season-card').waitFor();
  // 한 번 참여했던 사람(권하기를 본 셈)에게는 기록 탭에도 다시 참여하는 카드가 있다
  check(await page.locator('.league-card.is-empty .league-join').count() === 1, '그만둔 뒤 참여 안내가 없습니다');
  const calls = server.calls.length;
  await page.clock.fastForward(10000);
  await page.waitForTimeout(300);
  check(server.calls.length === calls, '그만뒀는데 리그 함수를 또 불렀습니다: ' + JSON.stringify(server.calls.slice(calls)));
}

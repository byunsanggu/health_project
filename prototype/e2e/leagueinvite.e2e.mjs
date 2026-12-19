// 주간 리그 — 권하기 · 그날까지의 상한(league.e2e.mjs와 같은 가짜 서버).
//   · 리그 밖 사람이 끝난 지난 두 주에 약속을 다 지켰으면, 운동 끝 카드에 한 번 "2주 연속 약속을 지켰습니다 · 주간 리그 참여해 보기 ›"
//     — 서버 없는 앱 · 운동 전 오늘 화면 · 다음 날에는 없다. "괜찮습니다"면 다시는 없다. 눌러서 참여하면(동의 → 별명) 다시는 없다
//   · 기록 탭의 리그 참여 카드는 권할 때가 된 뒤(또는 권하기를 본 뒤)에만 — 서버 없는 앱 · 처음 온 사람에게는 없다
//   · 폰은 그 주 그날까지 올릴 수 있는 점수(월요일 500 … 일요일 740)를 넘겨 보내지 않는다 — 폰 시계가 서울보다 앞선 나라에서도
import { join } from 'node:path';
import { begin, check, elementShot, onboard, tab } from './lib.mjs';
import { fakeServer } from './league.e2e.mjs';

const SERVER = 'https://league-test.supabase.co';
const ME = '11111111-2222-4333-8444-555555555555';
const KEY = 'volume-coach.proto.state';
const INVITE = '2주 연속 약속을 지켰습니다 · 주간 리그 참여해 보기 ›';

function session(date, sets) {
  return { id: 'seed-' + date, date, sets, updatedAt: date + 'T20:00:00.000Z' };
}
const lift = (exerciseId, weightKg, reps, count) => Array.from({ length: count }, () => ({ exerciseId, weightKg, reps, rir: 2 }));

/**
 * 저장소를 고치고 다시 연다 — 앱이 떠 있는 채로 고치면 앱이 닫히며 자기 상태를 다시 적어 고친 것이 덮인다(lib.mjs freshStorage와
 * 같은 까닭). 앱이 없는 같은 주소의 파일로 먼저 옮겨 앱을 닫고, 고친 뒤에 연다.
 */
async function edit(page, url, { sessions = [], settings = null, remote = null } = {}) {
  await page.goto(new URL('manifest.webmanifest', url).href);
  await page.evaluate(({ key, sessions, settings, remote }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.sessions = (saved.sessions || []).concat(sessions);
    if (settings) Object.assign(saved.settings, settings);
    localStorage.setItem(key, JSON.stringify(saved));
    if (remote) localStorage.setItem('volume-coach.remote', JSON.stringify(remote));
  }, { key: KEY, sessions, settings, remote });
  await page.goto(url);
  await settle(page);
}

async function reopen(page) {
  await page.reload();
  await settle(page);
}

async function settle(page) {
  await page.waitForSelector('.tabbar [role="tab"]');
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(150);
  }
  await tab(page, '오늘');
}

export default async function ({ page, url, out, shot }) {
  const server = fakeServer();
  await page.route(SERVER + '/**', server.handle);
  const shots = async (name, selector) => {
    const take = async (suffix) => {
      if (selector) {
        await elementShot(page.locator(selector).first(), join(out, `league-${name}-${suffix}.png`));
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

  // 알림 구독을 흉내 낸다(알림을 켠 사람만 — 설정 nudgeOn) — 빌드에 알림 열쇠가 없어 push.js가 꺼져 있다
  await page.addInitScript(() => {
    let real;
    Object.defineProperty(window, 'FitPush', {
      configurable: true,
      get() { return real; },
      set(value) {
        real = Object.assign(value, {
          configured: () => true,
          permission: () => 'granted',
          current: () => Promise.resolve({ endpoint: 'https://push.example.test/sub', p256dh: 'key', auth: 'auth' }),
        });
      },
    });
  });
  const queued = [];
  page.on('request', (req) => {
    if (req.url().startsWith(SERVER + '/rest/v1/rpc/queue_nudge')) queued.push(JSON.parse(req.postData() || '{}'));
    if (req.url().startsWith(SERVER + '/rest/v1/rpc/cancel_nudge')) queued.push({ cancel: true });
  });

  // 주 2회 약속 — 끝난 지난 두 주(11/30 · 12/7 주)를 월 · 목으로 다 지켰다. 오늘은 12월 16일(수)
  await page.clock.install({ time: new Date('2026-12-16T10:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { days: 2 });
  await edit(page, url, { sessions: ['2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10'].map((date) => session(date, lift('barbell-bench-press', 60, 8, 3))) });

  // ── 1. 서버 없는 앱 — 운동을 마쳐도 권하지 않는다(참여할 수 없다)
  check(await page.locator('#screen .league-invite').count() === 0, '운동 전 오늘 화면에 리그 권하기가 있습니다');
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  await page.locator('.now-done').or(page.getByRole('button', { name: /^1세트 완료/ })).first().click();
  await page.goBack({ waitUntil: 'commit' }).catch(() => null);
  await page.waitForSelector('.start-cta');
  check(await page.locator('#screen .league-invite').count() === 0, '운동 중 오늘 화면에 리그 권하기가 있습니다');
  await page.locator('#screen button', { hasText: /세트 요약$/ }).click();
  check(await page.locator('dialog[open] .league-invite').count() === 0, '운동 끝 창(요약)에 리그 권하기가 있습니다 — 끝 카드에만');
  await page.locator('dialog[open] button', { hasText: '오늘 마치기' }).click();
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(150);
  }
  await page.locator('.done-card').waitFor();
  check(await page.locator('.done-card .league-invite').count() === 0, '서버 없는 앱인데 리그를 권했습니다');
  await tab(page, '기록');
  await page.locator('.season-card').waitFor();
  check(await page.locator('#screen .league-card').count() === 0, '서버 없는 앱의 기록 탭에 리그 참여 카드가 있습니다');
  await tab(page, '오늘');

  // ── 2. 로그인한 사람(가짜 서버, 리그 밖) — 운동 끝 카드에 한 줄
  await edit(page, url, { remote: {
    url: SERVER, anonKey: 'sb_publishable_league_test_key', accessToken: 'test-access', refreshToken: 'test-refresh', userId: ME, ownerId: ME,
  } });
  const invite = page.locator('.done-card .league-invite');
  await invite.waitFor();
  check((await invite.locator('.league-invite-text').textContent()) + (await invite.locator('.league-invite-go').textContent()) === INVITE,
    '권하는 한 줄: ' + await invite.textContent());
  check((await invite.locator('.league-invite-no').textContent()) === '괜찮습니다', '괜찮습니다 단추');
  check(await page.locator('.done-card .league-done-line').count() === 0, '참여 안 했는데 리그 한 줄이 있습니다');
  check(!server.calls.some(([name]) => name === 'league_put_week' || name === 'league_join'), '권하기만 했는데 리그 함수를 불렀습니다');
  await shots('8-invite', '.done-card');
  await shots('8-invite-screen');
  // 권할 때가 됐으니(두 주 연속 약속) 기록 탭에도 참여 카드가 있다 — 처음 온 사람에게는 없던 카드
  await tab(page, '기록');
  await page.locator('#screen .league-card.is-empty .league-join').waitFor();
  check((await page.locator('#screen .league-card.is-empty .league-join').textContent()).trim() === '주간 리그 참여하기', '기록 탭 참여 단추');
  await tab(page, '오늘');
  await invite.waitFor();

  // 눌러 보고 그만둬도 그대로(참여 창 — 동의부터)
  await invite.locator('.league-invite-go').click();
  await page.locator('dialog[open] .league-join-sheet .league-consent').waitFor();
  await page.locator('dialog[open] .league-cancel').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await invite.waitFor();

  // ── 3. 한 번만 — 다음 날에는 다시 권하지 않는다(처음 권한 날만). 기록 탭의 참여 카드는 남는다(한 번 본 사람)
  await edit(page, url, { settings: { leagueInvite: { dismissed: false, offeredOn: '2026-12-15' } } });
  await page.locator('.done-card').waitFor();
  check(await page.locator('.done-card .league-invite').count() === 0, '어제 권했는데 오늘 또 권했습니다');
  await tab(page, '기록');
  await page.locator('#screen .league-card.is-empty .league-join').waitFor();
  await tab(page, '오늘');

  // ── 4. "괜찮습니다" — 바로 사라지고, 다시 열어도 없다
  await edit(page, url, { settings: { leagueInvite: null } });
  await invite.waitFor();
  await invite.locator('.league-invite-no').click();
  check(await page.locator('.done-card .league-invite').count() === 0, '괜찮습니다를 눌렀는데 남았습니다');
  await reopen(page);
  await page.locator('.done-card').waitFor();
  check(await page.locator('.done-card .league-invite').count() === 0, '괜찮습니다를 눌렀는데 다시 떴습니다');
  let store = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  check(store.settings.leagueInvite && store.settings.leagueInvite.dismissed === true, '괜찮습니다가 남지 않았습니다: ' + JSON.stringify(store.settings.leagueInvite));

  // ── 5. 거기서 참여 — 동의 → 별명 → 참여하면 끝 카드는 리그 한 줄로 바뀌고, 다시는 권하지 않는다
  await edit(page, url, { settings: { leagueInvite: null } });
  await invite.waitFor();
  await invite.locator('.league-invite-go').click();
  await page.locator('dialog[open] .league-agree').click();
  await page.locator('dialog[open] .text-input').fill('새벽리프터');
  await page.locator('dialog[open] .league-go').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  check(server.calls.some(([name]) => name === 'league_join'), '참여하기를 눌렀는데 서버에 들지 않았습니다');
  await page.locator('.done-card .league-done-line').waitFor();
  check(await page.locator('.done-card .league-invite').count() === 0, '참여했는데 권하기가 남았습니다');
  store = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  check(store.settings.consent.includes('league') && store.settings.league && store.settings.league.joined, '참여가 남지 않았습니다');
  check(store.settings.leagueInvite && store.settings.leagueInvite.dismissed === true, '참여했는데 권하기가 다시 뜰 수 있습니다');
  await shots('9-after-join', '.done-card');

  // ── 월요일 리그 결과 알림(알림을 켠 참가자만) — 이번 주에 부를 운동 알림이 있으면 그것이 먼저, 없을 때만 다음 월요일에 한 줄
  //    오늘(수) 한 번 했고 약속은 2번 — 내일 부를 운동 알림이 있다 → 리그 알림은 건너뛴다
  const waitQueue = async (from) => {
    await page.clock.fastForward(5000);
    for (let i = 0; i < 60 && queued.length === from; i += 1) await page.waitForTimeout(100);
    return queued.slice(from);
  };
  let mark = queued.length;
  await edit(page, url, { settings: { nudgeOn: true } });
  let got = await waitQueue(mark);
  check(got.length > 0 && got[got.length - 1].nudge_title && got[got.length - 1].nudge_title !== '지난주 리그 결과가 나왔습니다',
    '부를 운동 알림이 있는데 리그 알림을 걸었습니다: ' + JSON.stringify(got));
  //    이번 주 월요일에도 했다 — 약속을 지켜 이번 주에 부를 날이 없다 → 다음 월요일(12/21) 늘 받던 시각(18시)에 리그 알림
  //    (앞 화면이 닫히기 전에 걸어 둔 운동 알림 요청이 늦게 올 수 있다 — 새 화면이 마지막으로 건 것을 본다)
  mark = queued.length;
  await edit(page, url, { sessions: [session('2026-12-14', lift('barbell-bench-press', 60, 8, 3))] });
  await page.clock.fastForward(5000);
  for (let i = 0; i < 80 && !queued.slice(mark).some((item) => item.nudge_title === '지난주 리그 결과가 나왔습니다'); i += 1) await page.waitForTimeout(100);
  await page.waitForTimeout(500);
  got = queued.slice(mark);
  const notice = got[got.length - 1] || {};
  check(notice.nudge_title === '지난주 리그 결과가 나왔습니다' && notice.nudge_body === '기록 탭에서 볼 수 있습니다.',
    '리그 알림 문구: ' + JSON.stringify(got));
  check(notice.at === '2026-12-21T09:00:00.000Z', '리그 알림 시각(다음 월요일 18시): ' + notice.at);
  check(!/\d/.test(notice.nudge_body) && Object.keys(notice).sort().join(',') === 'at,nudge_body,nudge_title,sub', '리그 알림에 실린 것: ' + JSON.stringify(notice));
  await edit(page, url, { settings: { nudgeOn: false } });

  // 지금까지 올린 점수는 모두 그날 상한 아래(수요일 580)
  for (let i = 0; i < 40 && !server.calls.some(([name]) => name === 'league_put_week'); i += 1) await page.waitForTimeout(100);
  const puts = () => server.calls.filter(([name]) => name === 'league_put_week').map(([, body]) => body);
  const overCeiling = () => page.evaluate((bodies) => bodies.filter((body) =>
    body.week_points > window.FitEngine.leaguePointsCeiling(body.week, Date.now())), puts());
  check(puts().length > 0, '참여했는데 점수를 올리지 않았습니다');
  check((await overCeiling()).length === 0, '그날 상한을 넘겨 올렸습니다: ' + JSON.stringify(await overCeiling()));

  // ── 6. 폰 시계가 서울보다 다섯 시간 앞선 나라(UTC+14) — 서울은 월요일 저녁인데 폰은 화요일 새벽이다.
  //       폰은 월 · 화 이틀치(약속 2번 400 + 세트 40 × 2 + 지난번(12/10 벤치 세 세트)보다 나아진 세트 셋 45 = 525점)를 세지만,
//       서울 월요일 상한 500으로 맞춰 보낸다.
  //       시간대는 창마다 정해지므로 같은 저장소를 그 시간대의 새 창(같은 브라우저)으로 옮겨 연다
  const dump = await page.evaluate(() => {
    const items = {};
    for (const key of Object.keys(localStorage)) items[key] = localStorage.getItem(key);
    return items;
  });
  await page.goto('about:blank');
  const saved = JSON.parse(dump[KEY]);
  saved.sessions = saved.sessions.concat([
    session('2026-12-21', [...lift('barbell-bench-press', 62.5, 8, 4), ...lift('barbell-row', 50, 10, 16)]),
    session('2026-12-22', lift('barbell-row', 50, 10, 20)),
  ]);
  dump[KEY] = JSON.stringify(saved);
  const away = await page.context().browser().newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Pacific/Kiritimati',
  });
  try {
    await away.route('**/vendor/three.min.js', (route) => route.abort());
    const phone = await away.newPage();
    const errors = [];
    phone.on('pageerror', (err) => errors.push(err.message));
    await phone.route(SERVER + '/**', server.handle);
    await phone.clock.install({ time: new Date('2026-12-21T20:30:00+09:00') });
    await phone.addInitScript((items) => {
      if (sessionStorage.getItem('moved')) return;
      for (const key of Object.keys(items)) localStorage.setItem(key, items[key]);
      sessionStorage.setItem('moved', '1');
    }, dump);
    const before = puts().length;
    await phone.goto(url);
    await phone.waitForSelector('.tabbar [role="tab"]');
    check(await phone.evaluate(() => new Date().getDate()) === 22, '폰 날짜가 서울보다 앞서지 않았습니다');
    for (let i = 0; i < 80 && !puts().slice(before).some((body) => body.week === '2026-12-21'); i += 1) await phone.waitForTimeout(100);
    const sent = puts().slice(before).filter((body) => body.week === '2026-12-21');
    check(sent.length > 0, '새 주 점수를 올리지 않았습니다: ' + JSON.stringify(puts().slice(before)));
    check(sent.every((body) => body.week_points === 500), '서울 월요일 상한 500으로 맞춰 보내지 않았습니다: ' + JSON.stringify(sent));
    const counted = await phone.evaluate(() => {
      const E = window.FitEngine;
      return { ceiling: E.leaguePointsCeiling('2026-12-21', Date.now()), seoul: E.leagueSeoulDate(Date.now()) };
    });
    check(counted.ceiling === 500 && counted.seoul === '2026-12-21', '서울 날짜 · 상한: ' + JSON.stringify(counted));
    const over = await phone.evaluate((bodies) => bodies.filter((body) =>
      body.week_points > window.FitEngine.leaguePointsCeiling(body.week, Date.now())), puts());
    check(over.length === 0, '그날 상한을 넘겨 올렸습니다: ' + JSON.stringify(over));
    // 기록 탭 카드도 같은 점수 — 조 사람에게 보이는 점수와 내 화면이 다르지 않게(내역은 그대로라 합이 더 크다)
    for (let i = 0; i < 4 && await phone.locator('dialog[open]').count(); i += 1) {
      await phone.locator('dialog[open] .modal-close').first().click().catch(() => {});
      await phone.waitForTimeout(150);
    }
    await phone.locator('.tabbar [role="tab"]', { hasText: '기록' }).click();
    const total = phone.locator('.league-card:not(.is-empty) .league-total');
    await total.waitFor();
    check((await total.textContent()).includes('500점'), '기록 탭 리그 점수: ' + await total.textContent());
    const parts = await phone.locator('.league-card:not(.is-empty) .league-part-points').allTextContents();
    check(parts.join(' · ') === '400점 · 80점 · 45점', '점수 내역: ' + parts.join(' · '));
    check((await phone.locator('.league-card .league-ceiling').textContent()).startsWith('오늘까지는 500점까지만 셉니다'), '상한 안내가 없습니다');
    await phone.setViewportSize({ width: 390, height: 2200 });
    await elementShot(phone.locator('.league-card:not(.is-empty)'), join(out, 'league-10-ceiling-card-390.png'));
    check(errors.length === 0, '페이지 오류: ' + errors.join(' | '));
  } finally {
    await away.close();
  }
}

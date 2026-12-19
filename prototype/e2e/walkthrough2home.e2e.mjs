// 두 번째 걷기 점검 — 중급 남성 · 홈짐(덤벨) · 주 4회. 하루 두 번 · 없는 기구 · 새 과정 · 가장 바쁜 오늘.
//   고친 것이 다시 생기지 않는지 본다(AUDIT-2):
//   · 하루 두 번 한 날 끝 카드 — 세트 수는 두 운동을 합쳐서("오늘 모두 N세트"), 두 번째 운동 것만이 아니다
//   · 하루 두 번 한 주 — 약속 칸 "4번 중 4번 · 지켰습니다" 아래 리포트가 "3번 했습니다 · 계획은 4번이었습니다"라고 하지 않는다
//   · 없는 기구 알림은 한 칸(바꾼 종목 · 대체가 없어 건너뛰는 종목을 줄로) — 같은 "기구" 칸이 두 장 쌓이지 않는다
//   · "다음 주 … 그대로" 한 줄은 오늘 목록에 있는 이름만(오늘 건너뛰는 라잉 레그컬을 "그대로"라고 하지 않는다)
//   · 서킷 설명에 "크로스핏"이 없다
//   · 새 과정 카드 — 집에 없는 기구라 늘 바꿔 하던 종목(바벨 벤치프레스 → 덤벨 플로어 프레스)을 "바뀐 메인 종목"이라고 하지 않는다
//   · 가장 바쁜 오늘 — 시작 버튼 위 고를 카드는 한 장(엔진 todayCards.ts 차례: 통증 질문 → 쉬다 온 날 → 따라잡기 → 새 과정 …),
//     답하면 같은 날 다음 카드가 그 자리에, 알려 주기만 하는 것(없는 기구)은 자세히 보기 안에
//   · 내 루틴 창의 날 이름은 오늘 화면과 같은 쉬운 이름(상체 ①)
import { check, begin, doneSet, gymTab, skipRest, stageMenu, tab, todayDetail, walkWizard } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const ORDER = ['painAsk', 'comebackAsk', 'catchUp', 'blockNews', 'painChange', 'planNote', 'comebackOn', 'equipment', 'recap'];
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

/** 앱을 닫고(같은 주소의 다른 파일로) 저장소를 고친 뒤 그 시각으로 다시 연다 */
async function edit(page, url, when, fn, arg) {
  await page.goto(new URL('manifest.webmanifest', url).href);
  if (when) await page.clock.setSystemTime(new Date(when));
  if (fn) {
    await page.evaluate(({ key, fn, arg }) => {
      const state = JSON.parse(localStorage.getItem(key));
      (new Function('state', 'arg', fn))(state, arg);
      localStorage.setItem(key, JSON.stringify(state));
    }, { key: KEY, fn, arg });
  }
  await page.goto(url);
  await page.waitForSelector('.tabbar [role="tab"], #focus:not([hidden])');
  // 시즌이 끝난 날의 대회 화면 — 결과만 보고 넘긴다
  await page.waitForSelector('.ceremony-skip', { timeout: 1200 }).catch(() => {});
  if (await page.locator('.ceremony-skip').count()) {
    await page.locator('.ceremony-skip').click();
    await page.locator('.ceremony-next').click();
  }
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  if (await page.locator('.tabbar [role="tab"]').count()) await tab(page, '오늘');
}

/** 그날 프로그램 날(templates[t]) 종목으로 세 세트씩 넣는다 */
const SEED = `
  const t = state.program.templates[arg.t % state.program.templates.length];
  const sets = [];
  t.slots.forEach((slot) => { for (let k = 0; k < 3; k += 1) sets.push({ exerciseId: slot.exerciseId, weightKg: 20, reps: 8, rir: 2 }); });
  state.sessions = state.sessions.concat([{ id: 'home-' + arg.date, date: arg.date, sets, updatedAt: arg.date + 'T11:00:00Z' }]);
`;

async function quickDay(page, sets = 1) {
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  for (let i = 0; i < sets; i += 1) { await doneSet(page); await skipRest(page); }
  await page.evaluate(() => { const toast = document.getElementById('pt-toast'); if (toast) toast.remove(); });
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  await page.locator('.done-card').waitFor();
}

/** 시작 버튼 위 고를 카드 — 몇 장 · 어느 카드 */
const aboveCards = (page) => page.evaluate(() => [...document.querySelectorAll('#screen [data-today-card]')].map((node) => node.getAttribute('data-today-card')));

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-02T07:00:00+09:00') }); // 월 아침
  await page.goto(url);
  await walkWizard(page, { level: '중급', sex: '남성', days: 4, weight: 78 });
  await page.waitForSelector('.tabbar [role="tab"]');
  await gymTab(page);
  await page.locator('.gym-here').getByRole('button', { name: '기구 고치기' }).click();
  await page.locator('dialog .chip-row .pick', { hasText: '홈짐' }).click();
  await page.locator('dialog[open] .modal-close').click();
  await edit(page, url, '2026-11-02T07:00:00+09:00');

  /* ── 1) 월요일 아침 · 저녁(다음 운동 미리 하기) — 끝 카드 세트는 두 운동을 합쳐서 ─────────────── */
  await quickDay(page, 2);
  await page.clock.setSystemTime(new Date('2026-11-02T19:00:00+09:00'));
  await page.locator('.done-card .second-open').click();
  await page.locator('dialog[open] .second-next').click();
  await page.locator('.second-kicker').waitFor();
  await quickDay(page, 1);
  check(await text(page, '.done-card .done-time') === '오늘 모두 3세트를 했습니다.', '두 번 한 날 끝 카드 세트 줄: ' + await text(page, '.done-card .done-time'));

  /* ── 2) 목요일(하체 ②) — 없는 기구 알림 한 칸 · "그대로" 줄은 오늘 목록 이름만 · 서킷 설명 ───────────── */
  await edit(page, url, '2026-11-05T18:00:00+09:00', SEED, { date: '2026-11-04', t: 2 });
  const notices = await page.locator('#screen .notice').allTextContents();
  const equip = notices.filter((line) => /없는 기구/.test(line));
  check(equip.length === 1, '없는 기구 알림이 ' + equip.length + '칸입니다: ' + equip.join(' / '));
  check(/바꿨습니다/.test(equip[0]) && /건너뜁니다/.test(equip[0]), '기구 알림 한 칸에 바꾼 것 · 건너뛰는 것이 같이 없습니다: ' + equip[0]);
  const skippedLine = (await page.locator('#screen .notice.equip-swaps .equip-line').allTextContents()).find((line) => /건너뜁니다/.test(line)) || '';
  const skipped = skippedLine.split(' — ')[0].trim();
  check(skipped.length > 0, '오늘 건너뛰는 종목 줄이 없습니다');
  const variety = await text(page, '.variety-line');
  check(!variety.includes(skipped), '"그대로" 줄이 오늘 건너뛰는 종목(' + skipped + ')을 말합니다: ' + variety);
  const names = (await page.locator('.simple-row .name').allTextContents()).map((name) => name.trim());
  if (variety) {
    const kept = variety.split(' · ').slice(1).join(' · ').replace(/(?: 외 \d+개)?[은는] 그대로$/, '').split(' · ').filter(Boolean);
    check(kept.every((name) => names.includes(name)), '"그대로" 줄이 오늘 목록에 없는 종목을 말합니다: ' + variety + ' / 오늘: ' + names.join(', '));
  }
  await shot('1-home-thursday');
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  check(!(await text(page, '.circuit-card')).includes('크로스핏'), '서킷 카드에 "크로스핏"이 있습니다');
  await page.locator('#screen .circuit-undo', { hasText: '원래 운동으로 돌아가기' }).first().click();
  await page.locator('.circuit-card').waitFor({ state: 'detached' });

  /* ── 3) 월 · 하루 두 번 + 수 + 목 = 4번 — 약속 칸과 리포트가 같은 수 ────────────────────── */
  await edit(page, url, null, SEED, { date: '2026-11-05', t: 3 });
  await tab(page, '기록');
  check(/4번 중 4번/.test(await text(page, '.streak-card')), '약속 칸: ' + await text(page, '.streak-card'));
  const report = await text(page, '.nudge-wrap[data-nudge="report"]');
  check(!/계획은 \d+번이었습니다/.test(report), '약속을 지켰는데 리포트가 모자랐다고 합니다: ' + report);
  await tab(page, '오늘');

  /* ── 4) 새 과정(12월 14일) — 집에서 늘 바꿔 하던 종목을 "바뀐 메인 종목"이라고 하지 않는다 ───────────── */
  const dates = ['2026-11-09', '2026-11-10', '2026-11-12', '2026-11-13', '2026-11-16', '2026-11-17', '2026-11-19', '2026-11-20',
    '2026-11-23', '2026-11-24', '2026-11-26', '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-09'];
  await edit(page, url, null, `
    const t = state.program.templates;
    arg.forEach((date, i) => {
      const slots = t[i % t.length].slots;
      const sets = [];
      slots.forEach((slot) => { for (let k = 0; k < 3; k += 1) sets.push({ exerciseId: slot.exerciseId, weightKg: 20, reps: 8, rir: 2 }); });
      state.sessions.push({ id: 'home-' + date, date, sets, updatedAt: date + 'T11:00:00Z' });
    });
  `, dates);
  await edit(page, url, '2026-12-14T18:00:00+09:00');
  const news = page.locator('.block-news');
  check(await news.count() === 1, '새 과정 카드가 없습니다');
  check(await news.locator('.list-label', { hasText: '바뀐 메인 종목' }).count() === 0, '집에서 늘 하던 종목을 바뀐 메인 종목이라고 합니다: ' + await text(page, '.block-news'));
  check(!(await text(page, '.block-news')).includes('바벨 벤치프레스'), '새 과정 카드가 한 번도 안 한 바벨 벤치프레스를 말합니다');
  await shot('2-block-news');

  /* ── 5) 가장 바쁜 오늘(12월 24일 목) — 통증 질문 · 쉬다 온 날 · 따라잡기 · 새 과정(안 닫음) · 없는 기구가 한꺼번에 ────── */
  await edit(page, url, '2026-12-24T18:00:00+09:00', `
    state.checkIns = (state.checkIns || []).concat([{ date: '2026-12-09', pain: [{ joint: 'shoulder', score: 4 }], sleepHours: 7, soreness: 3 }]);
    state.settings.consent = (state.settings.consent || []).concat(['painData']);
    // 덤벨을 치웠다 — 오늘 종목이 없는 기구로 바뀐다
    state.answers.gym.equipmentIds = ['floor', 'resistance-bands'];
  `);
  let cards = await aboveCards(page);
  check(cards.length === 1 && cards[0] === 'painAsk', '가장 바쁜 날 시작 버튼 위 카드: ' + cards.join(', '));
  check(await page.locator('#screen .first-card').count() === 1, '오늘 첫 운동 카드가 없습니다');
  const ctaTop = (await page.locator('#screen .start-cta').boundingBox()).y;
  const firstBottom = await page.locator('#screen .first-card').evaluate((node) => node.getBoundingClientRect().bottom);
  check(firstBottom <= ctaTop, '가장 바쁜 날 오늘 첫 운동이 시작 버튼 아래로 밀렸습니다');
  await shot('3-busiest-390');
  // 알려 주기만 하는 없는 기구 알림은 자세히 안에
  await todayDetail(page);
  check(await page.locator('#screen .notice', { hasText: '없는 기구' }).count() === 1, '자세히 안에 없는 기구 알림이 없습니다');
  await page.locator('.today-more').click();
  // 답할 때마다 다음 카드가 그 자리에 — 차례대로, 늘 한 장
  let last = ORDER.indexOf('painAsk');
  await page.locator('#screen .pain-ask-ok').click();
  for (let guard = 0; guard < 4; guard += 1) {
    cards = await aboveCards(page);
    check(cards.length <= 1, '시작 버튼 위 카드가 한 장이 아닙니다: ' + cards.join(', '));
    if (!cards.length) break;
    const at = ORDER.indexOf(cards[0]);
    check(at > last, '카드 차례가 다릅니다: ' + cards[0] + ' (앞 ' + ORDER[last] + ')');
    last = at;
    if (cards[0] === 'comebackAsk') await page.locator('#screen .comeback button', { hasText: '아니요, 원래 무게로 하겠습니다' }).click();
    else if (cards[0] === 'catchUp') await page.locator('#screen .catchup-no').click();
    else if (cards[0] === 'blockNews') await page.locator('#screen .block-news-ok').click();
    else break;
  }

  /* ── 6) 내 루틴 — 날 이름은 오늘 화면과 같은 쉬운 이름 ────────────────────────── */
  await tab(page, '내 정보');
  await page.locator('.routine-start').click();
  const from = await text(page, 'dialog[open] .routine-from:has-text("지금 프로그램에서 고쳐 쓰기")');
  check(/상체 ①/.test(from) && !/상체 A/.test(from), '내 루틴 창의 날 이름: ' + from);
  await page.locator('dialog[open] .modal-close').first().click();
}

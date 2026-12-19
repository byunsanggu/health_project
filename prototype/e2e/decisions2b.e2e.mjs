// 두 번째 점검의 결정들 — 한 해 기록이 있는 사람.
//   · 2026-12-28 지난번 통증 질문 — 답 단추가 흐린 칩이 아니라 보통의 두 번째 단추(밝게 · 어둡게 둘 다 글자가 또렷하다)
//   · 2026-12-28 돌아보기 — "올해 N번"이 아니라 운동한 날 "올해 N일 운동했습니다"(기록 카드 · 창)
//   · 2027-01-27 한 달 쉬고 온 날 — 묻는 카드가 한 덩어리로 짧다(답마다의 설명은 "자세히" 뒤). 360×640에서 첫 운동이 시작 단추 위에 보인다
//   · 돌아오는 주에는 쉬는 시간을 배우지 않는다(가볍게 하는 주와 같다)
import { join } from 'node:path';
import { check, doneSet, elementShot, onboard, startWorkout, tab } from './lib.mjs';

const KEY = 'volume-coach.proto.state';
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

/** from ~ to(포함)에서 월 · 수 · 금 */
function days(from, to) {
  const out = [];
  for (let time = Date.parse(from + 'T00:00:00Z'); time <= Date.parse(to + 'T00:00:00Z'); time += 86400000) {
    if ([1, 3, 5].includes(new Date(time).getUTCDay())) out.push(new Date(time).toISOString().slice(0, 10));
  }
  return out;
}
const session = (date) => ({
  id: 'seed-' + date, date, updatedAt: date + 'T20:00:00.000Z',
  sets: [...Array(3)].map(() => ({ exerciseId: 'barbell-bench-press', weightKg: 60, reps: 8, rir: 2 }))
    .concat([...Array(3)].map(() => ({ exerciseId: 'lat-pulldown', weightKg: 45, reps: 10, rir: 2 }))),
});

/** 앱을 닫고 저장소를 고친 뒤 다시 연다(앱이 떠 있으면 닫히며 자기 상태로 덮는다) */
async function edit(page, url, change) {
  await page.goto(new URL('manifest.webmanifest', url).href);
  await page.evaluate(({ key, change }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.sessions = (saved.sessions || []).concat(change.sessions || []);
    saved.checkIns = (saved.checkIns || []).concat(change.checkIns || []);
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, change });
  await page.goto(url);
  await settle(page);
}

async function settle(page) {
  await page.waitForSelector('.tabbar [role="tab"]');
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(150);
  }
}

/** 글자와 바탕의 대비(WCAG) — 단추의 계산된 색으로 */
const contrastOf = (page, selector) => page.evaluate((sel) => {
  const node = document.querySelector(sel);
  const rgb = (value) => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => {
    const c = [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const style = getComputedStyle(node);
  const a = lum(rgb(style.color));
  const b = lum(rgb(style.backgroundColor));
  return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), color: style.color, bg: style.backgroundColor, weight: style.fontWeight };
}, selector);

export default async function ({ page, url, out, shot }) {
  const three = async (name, selector) => {
    const take = async (suffix) => {
      if (selector) await elementShot(page.locator(selector).first(), join(out, `decisions2b-${name}-${suffix}.png`));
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

  await page.clock.install({ time: new Date('2026-12-28T09:00:00+09:00') }); // 월
  await page.goto(url);
  // 아픈 곳에 맞춰 바꾸기(선택 동의)까지 켠 사람 — 지난번 통증을 다음 날 묻는다
  await onboard(page, { days: 3, consent: 'all' });
  const year = days('2026-06-01', '2026-12-25').concat(['2026-12-26']);
  const distinct = new Set(year).size;
  await edit(page, url, {
    sessions: year.map(session),
    checkIns: [{ id: 'checkin-2026-12-26', date: '2026-12-26', pain: [{ joint: 'shoulder', score: 4 }], updatedAt: '2026-12-26T20:00:00.000Z' }],
  });

  // ── 1. 지난번 통증 질문 — 답 단추 둘이 보통의 두 번째 단추(진한 글자 · 또렷한 대비)
  await tab(page, '오늘');
  await page.locator('#screen .pain-ask').waitFor();
  check((await text(page, '#screen .pain-ask-q')).includes('어깨'), '지난번 통증을 묻지 않습니다');
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const button of ['.pain-ask-ok', '.pain-ask-hurt']) {
      const c = await contrastOf(page, '#screen ' + button);
      check(c.ratio >= 7, `${scheme} ${button} 글자 대비 ${c.ratio.toFixed(2)} (${c.color} / ${c.bg})`);
      check(Number(c.weight) >= 600, `${scheme} ${button} 글자가 흐립니다: ${c.weight}`);
    }
    check(await page.locator('#screen .pain-ask .pick').count() === 0, '통증 질문 답이 아직 흐린 칩(pick)입니다');
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await three('1-pain-question', '#screen .pain-ask');
  await page.locator('#screen .pain-ask-ok').click();
  check(await page.locator('#screen .pain-ask').count() === 0, '답했는데 또 묻습니다');

  // ── 2. 돌아보기 — 운동한 날을 센다: "올해 N일 운동했습니다"(기록 카드 · 창 · 공유 글이 같은 줄)
  await tab(page, '기록');
  const card = page.locator('#screen .recap-card');
  await card.waitFor();
  const headline = `올해 ${distinct}일 운동했습니다`;
  check((await text(page, '#screen .recap-card-sub')) === headline, '기록 카드 한 줄: ' + await text(page, '#screen .recap-card-sub') + ' / ' + headline);
  await three('2a-recap-card', '#screen .recap-card');
  await card.click();
  await page.locator('dialog[open] .recap-headline').waitFor();
  check((await text(page, 'dialog[open] .recap-headline')) === headline, '창 한 줄: ' + await text(page, 'dialog[open] .recap-headline'));
  check(!/\d+번 운동했습니다/.test(await text(page, 'dialog[open]')), '창에 아직 "N번 운동했습니다"가 있습니다');
  await three('2b-recap-headline', 'dialog[open] .recap-sheet');
  await page.locator('dialog[open] .modal-close').first().click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // ── 3. 한 달 쉬고 온 날(1월 27일) — 묻는 카드가 짧다. 360×640에서 첫 운동이 시작 단추 위에 보인다
  await page.clock.setSystemTime(new Date('2027-01-27T09:00:00+09:00'));
  await page.reload();
  await settle(page);
  await tab(page, '오늘');
  // 지난번 통증을 또 묻는 날이면 먼저 답한다(시작 버튼 위 카드는 한 장)
  if (await page.locator('#screen .pain-ask').count()) await page.locator('#screen .pain-ask-ok').click();
  const comeback = page.locator('#screen .comeback.ask');
  await comeback.waitFor();
  await page.mouse.move(1, 1); // 앞에서 누른 자리에 마우스가 남아 첫 답 단추가 눌린 것처럼(hover) 찍히지 않게
  check((await page.locator('#screen .comeback-choice').allTextContents()).join(',') === '바빴어요,다쳤어요,아팠어요', '답 셋이 한 줄이 아닙니다');
  check(await page.locator('#screen .comeback-notes').count() === 0, '답마다의 설명이 처음부터 펼쳐져 있습니다');
  check((await text(page, '#screen .comeback-more')) === '자세히', '"자세히"가 없습니다');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(200);
  const fit = await page.evaluate(() => {
    const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    const card = box('#screen .comeback');
    const first = box('#screen .first-card');
    const cta = box('#screen .start-cta');
    const choices = [...document.querySelectorAll('#screen .comeback-choice')].map((node) => node.getBoundingClientRect().top);
    return card && first && cta ? { card: card.height, firstTop: first.top, ctaTop: cta.top, view: innerHeight, oneRow: new Set(choices.map(Math.round)).size === 1 } : null;
  });
  check(fit && fit.oneRow, '360폭에서 답 셋이 한 줄이 아닙니다: ' + JSON.stringify(fit));
  check(fit.card <= 220, '360폭 복귀 카드 높이 ' + (fit && fit.card) + 'px — 짧게 한 덩어리여야 합니다');
  check(fit.firstTop < fit.ctaTop - 24 && fit.firstTop < fit.view - 24, '360×640에서 첫 운동이 시작 단추 위에 보이지 않습니다: ' + JSON.stringify(fit));
  await shot('3a-comeback-360x640');
  await page.setViewportSize({ width: 390, height: 844 });
  await three('3b-comeback-card', '#screen .comeback');
  // 자세히 — 답마다 무엇이 달라지는지
  await page.locator('#screen .comeback-more').click();
  check(await page.locator('#screen .comeback-notes li').count() === 3, '자세히를 열었는데 설명 셋이 없습니다');
  check((await text(page, '#screen .comeback-more')) === '접기', '자세히를 열었는데 접기가 아닙니다');
  await three('3c-comeback-more', '#screen .comeback');
  await page.locator('#screen .comeback-choice', { hasText: '바빴어요' }).click();
  await page.waitForFunction(() => !document.querySelector('#screen .comeback.ask'));
  let stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  check(stored.settings.comeback && stored.settings.comeback.plan, '바빴어요를 골랐는데 복귀 조정이 없습니다');

  // ── 4. 돌아오는 주에는 쉬는 시간을 배우지 않는다 — 덜 쉬고 다음 세트를 해도 적지 않는다
  await startWorkout(page);
  await doneSet(page);
  await page.locator('#solo-stage #rest-remaining').waitFor();
  await page.clock.runFor(40000);
  await page.locator('#solo-stage .rest-now').click();
  await page.locator('#solo-stage .now-done').click();
  stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
  const learned = Object.values(stored.settings.restLearn || {}).flatMap((entry) => entry.sessions || []).flatMap((day) => day.rests || []);
  check(learned.length === 0, '돌아오는 주인데 쉰 시간을 적었습니다: ' + JSON.stringify(learned));
}

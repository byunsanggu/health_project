// 올해 돌아보기 · 지난달 돌아보기 — 시계를 돌려 가며(page.clock) 한 해 기록을 깔고 본다.
//   2026-12-28(월) 기록 탭 맨 위 "2026년 돌아보기 ›" → 창(줄들 · 이미지로 저장 · 공유 · 글로 복사하기) → 공유 이미지
//                  오늘 화면 한 줄 "2026년 돌아보기가 나왔습니다 ›"는 운동을 마친 뒤(또는 쉬는 날)에만, 돌아보기마다 한 번
//   2027-01-03(일) 올해(2026년) 돌아보기만 — 12월 돌아보기는 없다. 이미 본 돌아보기라 오늘 한 줄은 다시 안 뜬다
//   2027-02-02(화) 1월 돌아보기
//   2027-02-10(수) 아무것도 없다
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { begin, check, onboard, tab } from './lib.mjs';

const KEY = 'volume-coach.proto.state';

/** from ~ to(포함)에서 요일(0=월)이 weekdays에 든 날 */
function dates(from, to, weekdays) {
  const out = [];
  for (let time = Date.parse(from + 'T00:00:00Z'); time <= Date.parse(to + 'T00:00:00Z'); time += 86400000) {
    const weekday = (new Date(time).getUTCDay() + 6) % 7;
    if (weekdays.includes(weekday)) out.push(new Date(time).toISOString().slice(0, 10));
  }
  return out;
}

/** 2026년 — 월 · 수 · 금, 8월 첫 두 주는 월요일만(약속을 못 지킨 주 둘). 벤치는 달마다 2.5kg씩 */
const YEAR = dates('2026-01-05', '2026-12-25', [0, 2, 4])
  .filter((date) => !(date >= '2026-08-03' && date <= '2026-08-16') || new Date(date + 'T00:00:00Z').getUTCDay() === 1);
/** 2027년 1월 — 월 · 목(주 3회 약속에 두 번씩이라 약속을 지킨 주가 없다). 벤치는 넷째 주까지 80 → 85kg */
const JANUARY = dates('2027-01-04', '2027-01-29', [0, 3]);

function session(date) {
  const month = Number(date.slice(5, 7));
  const kg = date < '2027-01-01' ? 50 + 2.5 * (month - 1)
    : date < '2027-01-18' ? 80 : date < '2027-01-25' ? 82.5 : 85;
  const sets = [];
  for (let i = 0; i < 3; i += 1) sets.push({ exerciseId: 'barbell-bench-press', weightKg: kg, reps: 8, rir: 2 });
  for (let i = 0; i < 3; i += 1) sets.push({ exerciseId: 'barbell-row', weightKg: 40, reps: 10, rir: 2 });
  return { id: 'seed-' + date, date, sets, updatedAt: date + 'T20:00:00.000Z', startedAt: date + 'T19:00:00.000+09:00' };
}

/**
 * 저장소를 고치고 다시 연다 — 앱이 떠 있는 채로 고치면 앱이 닫히며 자기 상태를 다시 적어 고친 것이 덮인다(lib.mjs freshStorage와
 * 같은 까닭). 앱이 없는 같은 주소의 파일로 먼저 옮겨 앱을 닫고, 고친 뒤에 연다.
 */
async function edit(page, url, { sessions = [], settings = null } = {}) {
  await page.goto(new URL('manifest.webmanifest', url).href);
  await page.evaluate(({ key, sessions, settings }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.sessions = (saved.sessions || []).concat(sessions);
    if (settings) Object.assign(saved.settings, settings);
    localStorage.setItem(key, JSON.stringify(saved));
  }, { key: KEY, sessions: sessions.map(session), settings });
  await page.goto(url);
  await settle(page);
}

/** 다시 열고 창이 떠 있으면 닫는다 */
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
}

/** 한 세트만 하고 오늘을 닫는다 — 운동 끝 카드까지 */
async function quickWorkout(page) {
  await tab(page, '오늘');
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
  await page.locator('.now-done').or(page.getByRole('button', { name: /^1세트 완료/ })).first().click();
  await page.goBack({ waitUntil: 'commit' }).catch(() => null);
  await page.waitForSelector('.start-cta');
  await page.locator('#screen button', { hasText: /세트 요약$/ }).click();
  await page.locator('dialog[open] button', { hasText: '오늘 마치기' }).click();
  for (let i = 0; i < 4 && await page.locator('dialog[open]').count(); i += 1) {
    await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
    await page.waitForTimeout(150);
  }
  await page.locator('.done-card').waitFor();
}

export default async function ({ page, url, out, shot }) {
  // 같은 장면을 390 밝게 · 390 어둡게 · 360으로 — selector가 있으면 그것만(길면 화면을 늘려 전체를)
  const shots = async (name, selector) => {
    const take = async (suffix) => {
      if (selector) {
        const size = page.viewportSize();
        await page.setViewportSize({ width: size.width, height: 2000 });
        await page.waitForTimeout(150);
        await page.locator(selector).first().scrollIntoViewIfNeeded();
        await page.locator(selector).first().screenshot({ path: join(out, `recap-${name}-${suffix}.png`) });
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
  /** 공유 이미지 — 이 시험 브라우저에는 공유 시트가 없어 내려받기로 떨어진다. 그 파일을 남긴다 */
  const shareImage = async (name) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('dialog[open] .recap-share').click(),
    ]);
    const path = join(out, `recap-share-${name}.png`);
    await download.saveAs(path);
    const png = await readFile(path);
    // 폭 1080, 높이는 줄 수만큼(정사각형 1080 ~ 주간 리포트 크기 1350)
    const height = png.readUInt32BE(20);
    check(png.length > 20000 && png.readUInt32BE(16) === 1080 && height >= 1080 && height <= 1350, `공유 이미지 ${name}: ${png.length}바이트 · 높이 ${height}`);
  };

  await page.clock.install({ time: new Date('2026-12-28T10:00:00+09:00') }); // 월
  await page.goto(url);
  await onboard(page, { days: 3 });
  await edit(page, url, { sessions: YEAR });

  // ── 1. 2026-12-28 — 기록 탭 맨 위 "2026년 돌아보기 ›"
  await tab(page, '기록');
  const card = page.locator('#screen .recap-card');
  await card.waitFor();
  check((await card.locator('.recap-card-title').textContent()) === '2026년 돌아보기 ›', '기록 카드 제목: ' + await card.locator('.recap-card-title').textContent());
  check((await card.locator('.recap-card-sub').textContent()) === `올해 ${YEAR.length}번 운동했습니다`, '기록 카드 한 줄: ' + await card.locator('.recap-card-sub').textContent());
  check(await page.evaluate(() => {
    const first = document.querySelector('#screen .recap-card');
    const streak = document.querySelector('#screen .streak-card');
    return Boolean(first && streak && (first.compareDocumentPosition(streak) & Node.DOCUMENT_POSITION_FOLLOWING));
  }), '돌아보기 카드가 맨 위(이번 주 약속 카드 위)에 있지 않습니다');
  check(await page.locator('#screen .recap-card').count() === 1, '돌아보기 카드가 하나가 아닙니다');
  await shots('1-record-card', '#screen .recap-card');
  await shots('1-record-screen');

  // 오늘 화면 — 운동하는 날이면 시작 전에는 한 줄이 없다(쉬는 날이면 있어도 된다)
  await tab(page, '오늘');
  await page.locator('.start-cta').waitFor();
  const restToday = (await page.locator('.today-title').textContent()).includes('쉬는');
  if (!restToday) check(await page.locator('#screen .recap-row').count() === 0, '운동하는 날 시작 전에 돌아보기 한 줄이 있습니다');

  // ── 2. 창 — 줄들 · 이미지로 저장 · 공유 · 글로 복사하기
  await tab(page, '기록');
  await card.click();
  const sheet = page.locator('dialog[open] .recap-sheet');
  await sheet.waitFor();
  check((await page.locator('dialog[open] #modal-title').textContent()) === '2026년 돌아보기', '창 제목');
  check((await sheet.locator('.recap-headline').textContent()) === `올해 ${YEAR.length}번 운동했습니다`, '창 한 줄: ' + await sheet.locator('.recap-headline').textContent());
  const lines = await sheet.locator('.recap-line').evaluateAll((rows) => rows.map((row) => [row.dataset.line, row.querySelector('.recap-value').textContent]));
  const value = (key) => (lines.find(([k]) => k === key) || [])[1];
  check(value('weeks') === '51주 중 49주', '약속을 지킨 주: ' + JSON.stringify(lines));
  check(value('improved') === '바벨 벤치프레스 +37kg', '가장 많이 는 종목: ' + JSON.stringify(lines));
  check(value('records') === '11번', '새 최고 기록: ' + JSON.stringify(lines));
  check(!value('league'), '리그에 참여하지 않았는데 리그 줄이 있습니다');
  check(await sheet.locator('.recap-share').textContent() === '이미지로 저장 · 공유' && await sheet.locator('.recap-copy').textContent() === '글로 복사하기', '공유 단추');
  const sheetText = await sheet.innerText();
  check(!/체중|통증|아픈|식단|칼로리/.test(sheetText), '돌아보기에 몸 이야기가 있습니다: ' + sheetText);
  await shots('2-year-sheet', 'dialog[open]');
  await shareImage('year-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shareImage('year-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  // 시험 주소는 http라 클립보드 API가 없다 — 앱은 숨은 글칸을 골라 복사한다(fallbackCopy). 그 글칸에 든 글을 본다
  await page.evaluate(() => {
    window.__copied = null;
    const select = HTMLTextAreaElement.prototype.select;
    HTMLTextAreaElement.prototype.select = function () { window.__copied = this.value; return select.call(this); };
  });
  await sheet.locator('.recap-copy').click();
  const copied = await page.evaluate(() => (navigator.clipboard ? navigator.clipboard.readText().catch(() => window.__copied) : window.__copied));
  check(copied.startsWith('[볼륨 코치] 2026년 돌아보기\n올해 ' + YEAR.length + '번 운동했습니다\n\n· 약속을 지킨 주 51주 중 49주'), '복사한 글: ' + copied);
  check(!copied.includes('짐작'), '복사한 글에 덧말이 들어갔습니다: ' + copied);
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // ── 3. 오늘 한 줄은 돌아보기마다 한 번 — 이미 열어 본 돌아보기라 운동을 마쳐도 안 뜬다. 처음 보는 사람이면 뜬다
  await quickWorkout(page);
  check(await page.locator('#screen .recap-row').count() === 0, '이미 본 돌아보기인데 오늘 한 줄이 떴습니다');
  await edit(page, url, { settings: { recapSeen: {} } });
  await tab(page, '오늘');
  const row = page.locator('#screen .recap-row');
  await row.waitFor();
  check((await row.innerText()).replace(/\s+/g, ' ').trim() === '2026년 돌아보기가 나왔습니다 ›', '오늘 한 줄: ' + await row.innerText());
  check(await page.evaluate(() => {
    const done = document.querySelector('#screen .done-card');
    const line = document.querySelector('#screen .recap-row');
    return Boolean(done && line && (done.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING));
  }), '오늘 한 줄이 운동 끝 카드 아래에 있지 않습니다');
  await shots('3-today-row');
  await shots('3-today-row-only', '#screen .recap-row');
  // 같은 날 다시 열면 그대로(아직 안 눌렀다) — 누르면 창이 열리고, 닫으면 없어진다
  await reopen(page);
  await tab(page, '오늘');
  await row.waitFor();
  await row.click();
  await page.locator('dialog[open] .recap-sheet').waitFor();
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await page.locator('#screen .recap-row').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
  check(await page.locator('#screen .recap-row').count() === 0, '누른 뒤에도 오늘 한 줄이 남았습니다');
  await reopen(page);
  await tab(page, '오늘');
  check(await page.locator('#screen .recap-row').count() === 0, '다시 열었는데 오늘 한 줄이 또 떴습니다');
  // 기록 탭 카드는 기간 동안 그대로 — 오늘 운동까지 센다
  await tab(page, '기록');
  check((await page.locator('#screen .recap-card .recap-card-sub').textContent()) === `올해 ${YEAR.length + 1}번 운동했습니다`, '운동한 뒤 기록 카드: ' + await page.locator('#screen .recap-card .recap-card-sub').textContent());

  // ── 4. 2027-01-03 — 올해(2026년) 돌아보기만, 12월 돌아보기는 없다. 본 돌아보기라 오늘 한 줄도 없다
  await page.clock.setSystemTime(new Date('2027-01-03T10:00:00+09:00'));
  await reopen(page);
  await tab(page, '기록');
  await card.waitFor();
  check(await page.locator('#screen .recap-card').count() === 1, '1월에 돌아보기 카드가 하나가 아닙니다');
  check((await card.locator('.recap-card-title').textContent()) === '2026년 돌아보기 ›', '1월 기록 카드 제목: ' + await card.locator('.recap-card-title').textContent());
  check((await card.locator('.recap-card-sub').textContent()) === `2026년에 ${YEAR.length + 1}번 운동했습니다`, '1월 기록 카드 한 줄: ' + await card.locator('.recap-card-sub').textContent());
  check(!(await page.locator('#screen').innerText()).includes('12월 돌아보기'), '1월에 12월 돌아보기가 있습니다');
  await tab(page, '오늘');
  check(await page.locator('#screen .recap-row').count() === 0, '이미 본 올해 돌아보기가 1월에 또 떴습니다');

  // ── 5. 2027-02-02 — 1월 돌아보기(주 3회 약속에 두 번씩 — 지킨 주가 없다고 그대로 말한다)
  await page.clock.setSystemTime(new Date('2027-02-02T10:00:00+09:00'));
  await edit(page, url, { sessions: JANUARY });
  await tab(page, '기록');
  await card.waitFor();
  check((await card.locator('.recap-card-title').textContent()) === '1월 돌아보기 ›', '2월 기록 카드 제목: ' + await card.locator('.recap-card-title').textContent());
  check((await card.locator('.recap-card-sub').textContent()) === `1월에 ${JANUARY.length}번 운동했습니다`, '2월 기록 카드 한 줄: ' + await card.locator('.recap-card-sub').textContent());
  await card.click();
  await sheet.waitFor();
  const monthLines = await sheet.locator('.recap-line').evaluateAll((rows) => rows.map((r) => [r.dataset.line, r.querySelector('.recap-value').textContent]));
  const monthValue = (key) => (monthLines.find(([k]) => k === key) || [])[1];
  check(monthValue('weeks') === '4주 중 0주', '1월 약속을 지킨 주: ' + JSON.stringify(monthLines));
  check(monthValue('improved') === '바벨 벤치프레스 +7kg', '1월 가장 많이 는 종목: ' + JSON.stringify(monthLines));
  check(monthValue('records') === '3번', '1월 새 최고 기록: ' + JSON.stringify(monthLines));
  await shots('4-month-sheet', 'dialog[open]');
  await shareImage('month');
  await page.locator('dialog[open] .modal-close').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));

  // ── 6. 2027-02-10 — 아무것도 없다
  await page.clock.setSystemTime(new Date('2027-02-10T10:00:00+09:00'));
  await reopen(page);
  await tab(page, '기록');
  await page.locator('#screen .streak-card').waitFor();
  check(await page.locator('#screen .recap-card').count() === 0, '2월 10일에 돌아보기 카드가 있습니다');
  await tab(page, '오늘');
  check(await page.locator('#screen .recap-row').count() === 0, '2월 10일에 오늘 한 줄이 있습니다');
}

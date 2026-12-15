// 쉬는 시간 배우기(엔진 restLearn.ts) — "휴식이 2분이 아니라 더 안 필요할 수도 있어."
//   두 번(월요일 두 주) 첫 운동의 세트 사이 휴식을 1분 30초쯤에서 "바로 다음 세트"로 끝내면, 셋째 주 그 운동의 휴식은
//   1분 30초로 줄어 있고 그 휴식에 한 번 조용한 한 줄 "…는 쉬는 시간을 1분 30초로 줄였습니다 · 되돌리기"가 뜬다.
//   되돌리기 — 지금 휴식도 원래 길이로, 다음 휴식부터 원래대로, 이 운동은 더 맞추지 않는다. 기록은 이 폰에만(백업에는 실린다).
import { check, onboard, setChips, skipRest, stageMenu, startWorkout } from './lib.mjs';

const settings = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').settings || {}));
const text = async (page, selector) => ((await page.locator(selector).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const seconds = (clock) => { const [m, s] = clock.split(':').map(Number); return m * 60 + s; };
const remaining = async (page) => seconds(await text(page, '#solo-stage #rest-remaining'));

/** 390 밝게 · 어둡게 · 360 */
async function three(page, shot, name) {
  await shot(name + '-390-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(name + '-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.clock.runFor(100);
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.runFor(100);
}

/**
 * 하루 — 첫 운동의 세트를 다 하는데, 세트 사이 휴식은 restSec초 쉬고 "바로 다음 세트"로 끝낸다. 그리고 오늘을 닫는다.
 * 돌려주는 것: 첫 운동 이름 · 첫 휴식의 처음 길이(초)
 */
async function day(page, restSec) {
  await startWorkout(page);
  const name = await text(page, '#solo-stage .stage-name');
  const total = (await setChips(page, '#solo-stage')).total;
  let first = 0;
  for (let k = 0; k < total; k += 1) {
    await page.locator('#solo-stage .now-done').click();
    if (k === total - 1) break;
    if (!first) first = await remaining(page);
    await page.clock.runFor(restSec * 1000);
    await page.locator('#solo-stage .rest-now').click();
  }
  await skipRest(page);
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();
  return { name, first };
}

async function nextMonday(page, date) {
  await page.clock.setSystemTime(new Date(date + 'T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
}

export default async function ({ page, url, shot }) {
  await page.addInitScript(() => {
    try { localStorage.setItem('volume-coach.firstHints', JSON.stringify({ weight: true, done: true, rest: true })); } catch (err) { void err; }
  });
  await page.clock.install({ time: new Date('2026-11-02T18:00:00+09:00') }); // 월요일
  await page.goto(url);
  await onboard(page);

  // 1 · 2주 — 1분 30초 쉬고 바로 다음 세트
  const one = await day(page, 90);
  check(one.first >= 120, '첫 휴식이 생각보다 짧습니다: ' + one.first);
  const id = Object.keys((await settings(page)).restLearn || {})[0];
  const learned = (await settings(page)).restLearn[id];
  check(learned && learned.sessions.length === 1 && learned.sessions[0].rests.every((rest) => rest.by === 'person' && rest.a === 90),
    '쉰 시간이 적히지 않았습니다: ' + JSON.stringify(learned));
  await nextMonday(page, '2026-11-09');
  const two = await day(page, 90);
  check(two.name === one.name && two.first === one.first, '둘째 주 첫 운동 · 휴식이 다릅니다: ' + JSON.stringify([one, two]));

  // 3주 — 그 운동 휴식이 1분 30초로, 그 휴식에 한 번 조용한 한 줄
  await nextMonday(page, '2026-11-16');
  await startWorkout(page);
  check(await text(page, '#solo-stage .stage-name') === one.name, '셋째 주 첫 운동이 다릅니다');
  await page.locator('#solo-stage .now-done').click();
  check(await remaining(page) === 90, '셋째 주 휴식이 1분 30초가 아닙니다: ' + await remaining(page));
  const line = page.locator('#solo-stage .rest-learn-line');
  check(await line.count() === 1, '휴식을 줄였다는 한 줄이 없습니다');
  check((await text(page, '#solo-stage .rest-learn-text')) === one.name + '는 쉬는 시간을 1분 30초로 줄였습니다' ||
    (await text(page, '#solo-stage .rest-learn-text')) === one.name + '은 쉬는 시간을 1분 30초로 줄였습니다', '한 줄: ' + await text(page, '#solo-stage .rest-learn-line'));
  check(await text(page, '#solo-stage .rest-learn-undo') === '되돌리기', '한 줄에 되돌리기가 없습니다');
  check((await settings(page)).restLearn[id].news.seen === true, '한 줄을 보여 준 것이 적히지 않았습니다(한 번만)');
  await three(page, shot, '1-learned-line');

  // 되돌리기 — 지금 휴식도 원래 길이로(+1분), 한 줄은 사라지고, 이 운동은 더 맞추지 않는다
  const before = await remaining(page);
  await page.locator('#solo-stage .rest-learn-undo').click();
  await page.clock.runFor(200);
  check(Math.abs(await remaining(page) - (before + one.first - 90)) <= 1, `되돌렸는데 지금 휴식이 그대로입니다: ${before} → ${await remaining(page)}`);
  check(await page.locator('#solo-stage .rest-learn-line').count() === 0, '되돌렸는데 한 줄이 남았습니다');
  check(await page.locator('#solo-stage .rest-fix').count() === 0, '되돌렸는데 "앞으로 이렇게 할까요?"를 묻습니다');
  const off = (await settings(page)).restLearn[id];
  check(off.off === true && off.deltaSeconds === 0, '되돌린 것이 적히지 않았습니다: ' + JSON.stringify(off));
  await shot('2-undone');
  // 다음 휴식은 원래 길이 · 한 줄 없음
  await page.locator('#solo-stage .rest-now').click();
  await page.locator('#solo-stage .now-done').click();
  check(await remaining(page) === one.first, '되돌린 뒤 다음 휴식이 원래 길이가 아닙니다: ' + await remaining(page));
  check(await page.locator('#solo-stage .rest-learn-line').count() === 0, '한 줄이 또 뜹니다');
}

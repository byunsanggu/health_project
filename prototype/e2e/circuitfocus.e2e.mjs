// 오늘은 서킷으로 — 오늘 부위가 주인공. 오늘 운동을 서킷으로 바꾸면 흐름 줄 밑에 "오늘 부위" 한 줄이 뜨고(누르면 자세히:
//   그 부위는 근력 파트에서 제대로 하고, 서킷에서는 그 부위 동작 사이에 유산소 · 몸통을 넣어 쉬게 한다), 근력 파트가
//   그 부위 동작이다. 본 운동은 그 부위 동작으로 시작하고 한 바퀴에 둘까지다.
//   · 상체 날(주 4회 첫날): "가슴 · 등" — 근력 파트에 미는 동작 하나 · 당기는 동작 하나
//   · 내 루틴의 가슴 날: "가슴 위주" — 근력 파트가 가슴 미는 동작 둘(다른 각도)
//   360×640 · 390×844에서 가로로 밀리지 않는다.
import { check, onboard, openCircuitChoices, tab } from './lib.mjs';

const START = Date.parse('2026-11-24T18:00:00+09:00'); // 화요일

async function noSideScroll(page, label) {
  const over = await page.evaluate(() => {
    const doc = document.documentElement;
    const nodes = [doc, document.getElementById('screen')];
    return nodes.filter(Boolean).filter((node) => !node.hidden && node.scrollWidth > node.clientWidth + 1)
      .map((node) => (node.id || node.tagName) + ' ' + node.scrollWidth + '>' + node.clientWidth);
  });
  check(over.length === 0, label + ': 가로로 밀립니다 ' + over.join(', '));
}

const text = async (page, selector) => ((await page.locator(selector).first().textContent()) || '').trim();

/** 카드의 근력 파트 · 본 운동 동작 — 이름으로 종목을 찾아 어디를 주로 쓰는지(가장 큰 기여) */
async function cardMoves(page) {
  return page.evaluate(() => {
    const E = window.FitEngine;
    const byName = new Map(E.EXERCISES.map((item) => [item.name, item]));
    const describe = (node) => {
      const name = node.querySelector('.circuit-move-name').textContent.trim();
      const exercise = byName.get(name);
      if (!exercise) return { name, primary: null, pattern: null };
      const primary = Object.entries(exercise.contribution).sort((a, b) => b[1] - a[1])[0][0];
      return { name, primary, pattern: exercise.pattern };
    };
    const lifts = [...document.querySelectorAll('.circuit-card .circuit-lift')].map(describe);
    const list = document.querySelector('.circuit-main-label ~ .circuit-moves');
    const main = list ? [...list.querySelectorAll('.circuit-move')].map(describe) : [];
    return { lifts, main };
  });
}

async function addLifts(page, dayIndex, region, names) {
  await page.locator('dialog .routine-day').nth(dayIndex).locator('.routine-add').click();
  await page.locator('dialog .add-lift-regions .chip', { hasText: region }).click();
  for (const name of names) {
    await page.locator('dialog .add-lift-row', { has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) }).first().click();
  }
  await page.locator('dialog .routine-picked').click();
}

/** 카드의 오늘 부위 줄이 보이게 내려 두 화면 크기에서 찍고, 가로로 밀리지 않는지 본다 */
async function shotBoth(page, shot, name) {
  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size);
    await noSideScroll(page, size.width + '×' + size.height + ' ' + name);
    await page.evaluate(() => document.querySelector('.circuit-flow').scrollIntoView({ block: 'start' }));
    await shot(name + '-' + size.width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date(START) });
  await page.goto(url);
  await onboard(page, { days: 4 });

  // 1) 상체 날을 서킷으로 — 45분: "오늘 부위 · 가슴 · 등", 근력 파트는 밀기 하나 · 당기기 하나
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await openCircuitChoices(page);
  await page.locator('.circuit-length button', { hasText: '45분' }).click();
  await page.locator('.circuit-card .circuit-focus').waitFor();
  const upperLabel = await text(page, '.circuit-focus .circuit-focus-text');
  check(upperLabel === '가슴 · 등', '상체 날 오늘 부위가 다릅니다: ' + upperLabel);
  check(await page.evaluate(() => document.querySelector('.circuit-flow').nextElementSibling.classList.contains('circuit-focus')), '오늘 부위 줄이 흐름 줄 바로 밑에 없습니다');
  const upper = await cardMoves(page);
  check(upper.lifts.length === 2, '상체 날 근력 파트 동작이 둘이 아닙니다: ' + upper.lifts.map((lift) => lift.name).join(', '));
  check(upper.lifts.some((lift) => lift.primary === 'chest') && upper.lifts.some((lift) => lift.primary === 'back'),
    '상체 날 근력 파트가 가슴 하나 · 등 하나가 아닙니다: ' + JSON.stringify(upper.lifts));
  check(upper.main[0] && upper.main[0].primary === 'chest', '본 운동이 가슴 동작으로 시작하지 않습니다: ' + JSON.stringify(upper.main));
  await shotBoth(page, shot, '1-upper-swap');

  // 되돌린다 — 내 루틴으로 가슴 날을 만들어 다시 바꾼다
  await page.locator('.circuit-undo').click();
  await page.locator('.circuit-swap-link').waitFor();

  // 2) 내 루틴 — 가슴 날(벤치 · 플라이 · 푸시다운) · 등 날
  await tab(page, '내 정보');
  await page.waitForSelector('.routine-start, .routine-edit');
  await page.locator('.routine-start').click();
  await page.locator('dialog .routine-from', { hasText: '빈 칸에서 짜기' }).click();
  const dayName = page.locator('dialog .routine-day-name').first();
  await dayName.fill('가슴');
  await addLifts(page, 0, '가슴', ['바벨 벤치프레스', '케이블 플라이']);
  await addLifts(page, 0, '팔', ['트라이셉스 푸시다운']);
  await addLifts(page, 1, '등', ['랫 풀다운', '바벨 로우']);
  await page.locator('dialog .routine-day').nth(3).locator('.routine-day-head .pick').click();
  await page.locator('dialog .routine-day').nth(2).locator('.routine-day-head .pick').click();
  await page.locator('dialog .routine-save').click();
  await page.waitForFunction(() => !document.querySelector('dialog')?.open);
  await tab(page, '오늘');

  // 3) 가슴 날을 서킷으로 — "오늘 부위 · 가슴 위주", 근력 파트는 가슴 미는 동작 둘
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await openCircuitChoices(page);
  if (await page.locator('.circuit-length button[aria-pressed="true"]', { hasText: '45분' }).count() === 0) {
    await page.locator('.circuit-length button', { hasText: '45분' }).click();
  }
  await page.locator('.circuit-card .circuit-focus').waitFor();
  const chestLabel = await text(page, '.circuit-focus .circuit-focus-text');
  check(chestLabel === '가슴 위주', '가슴 날 오늘 부위가 다릅니다: ' + chestLabel);
  const chest = await cardMoves(page);
  check(chest.lifts.length === 2, '가슴 날 근력 파트 동작이 둘이 아닙니다: ' + chest.lifts.map((lift) => lift.name).join(', '));
  check(chest.lifts.every((lift) => lift.primary === 'chest' && lift.pattern === 'horizontalPush'),
    '가슴 날 근력 파트가 가슴 미는 동작이 아닙니다: ' + JSON.stringify(chest.lifts));
  check(chest.lifts[0].name !== chest.lifts[1].name, '가슴 날 근력 파트가 같은 동작 둘입니다');
  // 본 운동 — 가슴 동작으로 시작, 가슴(어깨 앞 · 팔 뒤 포함) 동작은 둘까지, 숨차기 · 몸통 · 유산소가 하나 이상
  const pressing = chest.main.filter((move) => ['chest', 'frontDelt', 'triceps'].includes(move.primary));
  check(chest.main[0] && chest.main[0].primary === 'chest', '본 운동이 가슴 동작으로 시작하지 않습니다: ' + JSON.stringify(chest.main));
  check(pressing.length >= 1 && pressing.length <= 2, '본 운동 가슴 동작이 1~2개가 아닙니다: ' + JSON.stringify(chest.main));
  check(chest.main.some((move) => move.primary === null || move.primary === 'abs' || move.pattern === 'core'),
    '본 운동에 유산소 · 몸통 동작이 없습니다: ' + JSON.stringify(chest.main));
  // 자세히 — 누르면 설명 한 줄
  check(!(await page.locator('.circuit-focus-note').isVisible()), '자세히를 누르기 전에 설명이 보입니다');
  await page.locator('.circuit-focus > summary').click();
  const note = await text(page, '.circuit-focus-note');
  check(note.startsWith('가슴은 근력 파트에서 제대로 하고, 서킷에서는 가슴 동작 사이에 유산소 · 몸통을 넣어 쉬게 합니다.'), '자세히 설명이 다릅니다: ' + note);
  await shotBoth(page, shot, '2-chest-swap');
}

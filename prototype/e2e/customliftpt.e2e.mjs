// 운동 직접 추가하기 — PT. 내가 만든 운동은 이름 녹음이 없다. 코치는 이름을 소리로 부르지 않고(화면에는 보인다) 이름 없는 말
//   ("다음 동작입니다" · "워밍업 …")을 한다. 들은 말은 전부 이미 녹음된 조각이다. 멈추지 않고 세트를 센다.
import { check, choosePt, focusText, liftFirst, onboard, ptGo, runUntil, threeShots, addCustomLift, begin } from './lib.mjs';

const NAME = '펙덱 리어델트';
const skip = (page) => page.locator('#focus .focus-skip').click();

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-18T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await addCustomLift(page, { name: NAME, base: '리버스 펙덱', startKg: 25 });
  // 둘째 운동으로 — 첫 운동을 넘기면 "다음 동작" 이동 안내가 나온다
  const firstName = ((await page.locator('.plan-row .name').first().textContent()) || '').trim();
  await liftFirst(page, NAME);
  await liftFirst(page, firstName.replace(/추가$/, ''));
  check(((await page.locator('.plan-row .name').nth(1).textContent()) || '').includes(NAME), '내가 만든 운동이 둘째가 아닙니다');
  await choosePt(page);
  await begin(page);

  // 몸 풀기 · 첫 운동 워밍업 · 1세트를 넘기고 1세트 하나 → 쉬는 동안 "다음 운동 ›"
  await runUntil(page, 'prep');
  if (await page.locator('#focus .focus-go', { hasText: '지금 시작' }).count()) await ptGo(page, '지금 시작');
  await page.clock.runFor(500);
  await skip(page);
  for (let i = 0; i < 6 && await runUntil(page, ['warm', 'count'], { maxMs: 20000 }) === 'warm'; i += 1) {
    await skip(page);
    await page.clock.runFor(300);
  }
  await ptGo(page, '바로 시작');
  for (let i = 0; i < 60; i += 1) {
    const text = await page.locator('#focus-num').textContent().catch(() => '');
    if (/^\d+$/.test(text) && Number(text) >= 2) break;
    await page.clock.runFor(500);
  }
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 8000, stepMs: 250 });
  const sub = await focusText(page, '.focus-skip-sub');
  check(sub === NAME, '"다음 운동 ›" 둘째 줄: ' + sub);
  const before = await page.evaluate(() => window.__said.length);
  await skip(page);
  await page.clock.runFor(1500);
  const transition = await page.evaluate((n) => window.__said.slice(n).join(' '), before);
  check(transition.includes('다음 동작입니다.'), '이름 없는 이동 안내가 아닙니다: ' + transition);
  check(!transition.includes(NAME), '이름을 소리로 말합니다: ' + transition);
  // 화면 자막에는 이름이 보인다
  check((await page.evaluate(() => document.getElementById('focus-say')?.textContent || '')).includes(NAME), '자막에 이름이 없습니다');
  check(await page.locator('#focus .alike-tag').count() >= 1, 'PT 그림에 "비슷한 동작"이 없습니다');
  await threeShots(page, shot, '1-pt-rest');

  // 쉬는 시간이 끝나면 내가 만든 운동 — 워밍업 · 세트 준비 말에도 이름이 없다. 한 세트 센다
  await runUntil(page, ['warm', 'count'], { maxMs: 200000, stepMs: 1000 });
  check((await focusText(page, '.focus-name-text')).includes(NAME), 'PT 화면 이름: ' + await focusText(page, '.focus-name-text'));
  for (let i = 0; i < 6 && await runUntil(page, ['warm', 'count'], { maxMs: 30000 }) === 'warm'; i += 1) {
    await skip(page);
    await page.clock.runFor(300);
  }
  await page.clock.runFor(3000);
  await threeShots(page, shot, '2-pt-set');
  await ptGo(page, '바로 시작');
  for (let i = 0; i < 60; i += 1) {
    const text = await page.locator('#focus-num').textContent().catch(() => '');
    if (/^\d+$/.test(text) && Number(text) >= 2) break;
    await page.clock.runFor(500);
  }
  await ptGo(page, '세트 완료');
  await runUntil(page, 'rest', { maxMs: 8000, stepMs: 250 });
  await page.clock.runFor(4000);

  // 들은 말 전부 — 이름은 한 번도 소리로 안 나가고, 모든 조각이 녹음(목소리 목록)에 있다
  const result = await page.evaluate(async (name) => {
    const E = window.FitEngine;
    const said = window.__said.slice();
    const voice = E.coachVoiceId('gentle', null);
    const list = await (await fetch('voice/' + voice + '/manifest.json')).json();
    const clips = new Set(list.clips || []);
    const missing = [];
    for (const text of said) {
      for (const sentence of E.speechSentences(text, (s) => clips.has(E.clipId(s)))) {
        for (const piece of sentence) if (!clips.has(E.clipId(piece))) missing.push(piece + ' ← ' + text);
      }
    }
    return { said, named: said.filter((text) => text.includes(name)), missing };
  }, NAME);
  check(result.said.length > 5, '들은 말이 너무 적습니다: ' + result.said.length);
  check(result.named.length === 0, '이름을 소리로 말했습니다: ' + result.named.join(' | '));
  check(result.missing.length === 0, '녹음 없는 조각: ' + result.missing.slice(0, 5).join(' | '));
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').settings || {}).todaySets || []);
  check(saved.some((set) => /^custom-/.test(set.exerciseId)), '내가 만든 운동 세트가 기록되지 않았습니다');
}

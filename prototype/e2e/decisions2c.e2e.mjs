// 두 번째 점검의 결정들 — 서킷 근력 파트의 코치 자막이 지금 자리의 말을 지킨다.
//   · 근력 파트 첫 말(1.6초 뒤)이 그 사이에 끝낸 세트의 휴식 안내를 덮어쓰지 않는다(전에는 파트 소개로 되돌아갔다)
//   · "‹ 이전"으로 돌아가면 자막은 다시 하는 그 세트 한 줄 — 앞 휴식 안내 · 파트 소개가 남지 않는다. 되돌리기면 다시 휴식 안내
//   · 다시 그려도(화면 크기가 바뀌어도) 그대로
import { check, onboard, openCircuitChoices } from './lib.mjs';

const say = (page) => page.evaluate(() => (document.getElementById('focus-say')?.textContent || '').trim());

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-11-24T18:00:00+09:00') }); // 화
  await page.goto(url);
  await onboard(page, { days: 4 });
  await page.locator('.circuit-swap-link').click();
  await page.locator('.circuit-card').waitFor();
  await openCircuitChoices(page);
  await page.locator('.circuit-length button', { hasText: '60분' }).click();
  await page.locator('.circuit-start').click();
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]');
  await page.locator('.circuit-skip').click();
  await page.waitForSelector('#focus[data-phase="circuit-strength"]');
  const first = (await page.locator('#focus .focus-name-text').textContent()).trim();

  // 1. 소개 말(1.6초 뒤) 전에 첫 세트를 끝냈다 — 소개가 휴식 안내를 덮어쓰지 않는다
  await page.locator('#focus .circuit-set-done').click();
  const rest = await say(page);
  check(/쉬고/.test(rest), '세트 뒤 휴식 안내가 자막에 없습니다: ' + rest);
  await page.clock.runFor(2500);
  check((await say(page)) === rest, '근력 파트 소개가 휴식 안내를 덮었습니다: ' + await say(page));
  // 다시 그려도 그대로
  await page.setViewportSize({ width: 360, height: 640 });
  await page.clock.runFor(300);
  check((await say(page)) === rest, '다시 그렸더니 자막이 바뀌었습니다: ' + await say(page));
  await page.setViewportSize({ width: 390, height: 844 });

  // 2. ‹ 이전 — 다시 하는 그 세트 한 줄
  await page.locator('#focus .circuit-prev').click();
  await page.clock.runFor(300);
  const back = await say(page);
  check(back.startsWith(first + ' 1세트 · ') && / × \d+회$/.test(back), '‹ 이전 뒤 자막이 지금 세트가 아닙니다: ' + back);
  check(!/쉬고|근력 파트/.test(back), '‹ 이전 뒤에 지난 말이 남았습니다: ' + back);
  await shot('1-circuit-back-say');
  await page.clock.runFor(3000);
  check((await say(page)) === back, '‹ 이전 뒤 자막이 다시 바뀌었습니다: ' + await say(page));

  // 3. 되돌리기 — 휴식으로 돌아가면 자막도 휴식 안내
  await page.locator('#pt-toast .undo-btn').click();
  await page.clock.runFor(300);
  check(/쉬고/.test(await say(page)), '되돌렸는데 자막이 휴식 안내가 아닙니다: ' + await say(page));
}

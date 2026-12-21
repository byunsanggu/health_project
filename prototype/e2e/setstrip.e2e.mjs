// 세트 칸 — 몇 세트 했는지 한눈에 보이고(운동 화면의 세트 띠 · 자세히의 세트 표), 세트는 "완료" 하나로 끝내고, 끝낸 세트를 고쳐도 지금 할 세트로 돌아가지 않는다.
//   예전에는 "고치기"가 그 세트를 안 한 것으로 되돌려서 2세트를 끝냈는데 1세트 화면이 떴다.
import { check, onboard, startWorkout, tab, doneSet, openDetail, setChips, skipRest, stageMenu } from './lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await startWorkout(page);
  await openDetail(page);

  const head = async () => {
    const boxes = page.locator('.set-strip').first().locator('.set-box');
    return (await boxes.count()) + '세트 중 ' + (await page.locator('.set-strip').first().locator('.set-box.done').count()) + '세트 끝';
  };
  const total = await page.locator('.set-strip').first().locator('.set-box').count();
  check(total >= 3, '세트 칸이 ' + total + '개입니다');
  check((await head()) === total + '세트 중 0세트 끝', '처음 머리줄: ' + await head());
  // 지금 할 줄은 테두리 · 색으로 보인다 — "지금" 글자는 뺐다
  check(await page.locator('.set-box.now').count() >= 1, '지금 할 칸 표시가 없습니다');
  check(!(await page.locator('.set-box.now').first().textContent()).includes('지금'), '"지금" 글자가 아직 있습니다');

  // 세트 끝내기는 버튼 하나 — 남은 힘을 묻지 않는다
  check(await page.locator('.now-rir').count() === 0, '남은 힘 버튼이 아직 있습니다');
  check((await page.locator('.now-done').textContent()).includes('1세트 완료'), '완료 버튼: ' + await page.locator('.now-done').textContent());
  await shot('0-simple');

  await doneSet(page);
  await doneSet(page);
  check((await head()) === total + '세트 중 2세트 끝', '두 세트 뒤 머리줄: ' + await head());
  check(await page.locator('.set-strip').first().locator('.set-box.done').count() === 2, '✓ 칸이 둘이 아닙니다');
  check((await page.locator('.set-box.now .set-no').first().textContent()).startsWith('3세트'), '지금 세트: ' + await page.locator('.set-box.now .set-no').first().textContent());
  await shot('1-strip');

  // 운동 화면의 세트 띠(자세히를 열지 않아도 보인다) — 세트 전부 · 끝낸 칸은 ✓와 한 숫자 · 지금 칸
  const chips = await setChips(page, '#solo-stage');
  check(chips && chips.total === total && chips.states === ['done', 'done', 'now'].concat(Array(total - 3).fill('next')).join(' '), '세트 띠: ' + JSON.stringify(chips));
  check(/^\d+(\.\d+)?×\d+$/.test(chips.texts[0]), '끝낸 칸 숫자: ' + chips.texts[0]);
  // 칸은 모두 누를 수 있다(끝낸 칸은 한 숫자, 지금 · 남은 칸은 계획을 고친다) — 끝에 "＋"(한 세트 더)
  check(await page.locator('#solo-stage .set-chips button.set-chip').count() === total && await page.locator('#solo-stage .set-chips .set-chip-add').count() === 1,
    '세트 띠의 칸을 다 누를 수 있고 끝에 "＋"가 있어야 합니다');
  // 끝낸 칸을 누르면 자세히의 세트 표 그 줄로 — 지금 세트는 그대로
  await page.locator('#solo-stage button.set-chip.done').nth(1).click();
  check(await page.locator('#solo-stage .set-strip .set-box.picked[data-set="1"]').count() === 1, '끝낸 칸을 눌렀는데 그 세트 줄로 가지 않았습니다');
  check((await setChips(page, '#solo-stage')).states === chips.states, '끝낸 칸을 눌렀더니 지금 세트가 바뀌었습니다');
  // ‹ 이전 — 띠도 같이(2세트가 다시 지금), 되돌리기로 그대로
  await page.locator('#solo-stage .stage-prev').click();
  check((await setChips(page, '#solo-stage')).states.startsWith('done now next'), '"‹ 이전" 뒤 세트 띠: ' + (await setChips(page, '#solo-stage')).states);
  await page.locator('#pt-toast .undo-btn').click();
  check((await setChips(page, '#solo-stage')).states === chips.states, '되돌리기 뒤 세트 띠: ' + (await setChips(page, '#solo-stage')).states);

  // 1세트 횟수를 그 줄에서 바로 고친다(창 없이) — 지금 할 세트는 그대로 3세트
  const reps = page.locator('.set-box.done').first().locator('.set-in-reps');
  await reps.fill('7');
  await reps.press('Enter');
  await reps.blur();
  check(await page.locator('dialog[open]').count() === 0, '고치는데 창이 떴습니다');
  await shot('2-edit');
  check(await page.locator('.set-box.done').first().locator('.set-in-reps').inputValue() === '7', '고친 횟수가 줄에 없습니다');
  check((await head()) === total + '세트 중 2세트 끝', '고치고 나서 머리줄: ' + await head());
  check((await page.locator('.set-box.now .set-no').first().textContent()).startsWith('3세트'), '고쳤더니 지금 세트가 바뀌었습니다');

  // 기록에도 고친 값이 들어갔다
  const saved = await page.evaluate(() => localStorage.getItem('volume-coach.proto.state') || '');
  check(saved.includes('"reps":7'), '저장된 기록에 고친 횟수가 없습니다');
  await shot('3-after');

  // 마지막 세트의 강도 기법(중급) — 쉬운 이름이 먼저이고, 누르면 하는 법 한 장과 "이 세트에 쓰기"
  //   (전에는 눌러도 화면에 아무 일이 없었다). 막힌 이유 줄은 아무에게도 띄우지 않는다
  check(await page.locator('.tech-blocked').count() === 0, '쓸 수 없는 강도 기법의 이유 줄이 보입니다');
  const techs = page.locator('.tech-row .pick');
  if (await techs.count()) {
    check(!/^(드롭세트|AMRAP)/.test((await techs.first().textContent()).trim()), '강도 기법 이름이 영어 · 현장 말부터입니다: ' + await techs.first().textContent());
    await techs.first().click();
    await page.locator('dialog .tech-use').click();
    check(await page.locator('.top-tag', { hasText: '이번 세트' }).count() === 1, '이 세트에 쓰기를 눌렀는데 세트에 표시가 없습니다');
  }

  // 원하는 사람은 내 정보에서 묻기를 켠다 — 켜면 "몇 개 더" 버튼이 돌아온다
  await tab(page, '내 정보');
  await page.locator('.coach-settings .segmented button', { hasText: '남은 횟수' }).click();
  await tab(page, '오늘');
  await skipRest(page);
  await page.locator('.now-rir .chip', { hasText: '2개 더' }).waitFor();
  check(await page.locator('.now-done').count() === 0, '묻기를 켰는데 완료 버튼이 그대로입니다');
}

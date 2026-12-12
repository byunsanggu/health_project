// 운동 직접 추가하기 — 백업 · 되찾기. 내려받은 파일에 내가 만든 운동(이름 · 비슷한 운동)이 실리고, 전부 지운 뒤 불러오면
//   기록이 그 이름으로 돌아오고 종목 추가에서도 다시 찾는다. 그 정의가 없는 예전 파일도 불러오고, 그 기록은 "지운 운동"으로 보인다.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addCustomLift, check, doneSet, liftFirst, onboard, openAddLift, stageMenu, startWorkout, tab } from './lib.mjs';

const NAME = '케이블 와이드 로우';

async function chooseFile(page, button, path) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.click()]);
  await chooser.setFiles(path);
}

/** 내 정보 › 전부 삭제 → 처음 설정 첫 장의 "쓰던 기록이 있습니다"로 그 파일을 불러와 이어 한다 */
async function wipeAndRestore(page, file) {
  await tab(page, '내 정보');
  await page.getByRole('button', { name: '전부 삭제' }).click();
  await page.locator('dialog').getByRole('button', { name: '네, 전부 삭제합니다' }).click();
  await page.waitForSelector('.backup-pick');
  await chooseFile(page, page.locator('.backup-pick'), file);
  await page.locator('.backup-ready').waitFor();
  await page.locator('.wizard-nav .primary').click();
  await page.waitForSelector('.tabbar [role="tab"]');
  await page.locator('dialog .backup-report').first().waitFor();
  await page.locator('dialog .modal-close').click();
}

export default async function ({ page, url, shot, out }) {
  await page.clock.install({ time: new Date('2026-11-18T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await addCustomLift(page, { name: NAME, base: '시티드 케이블 로우', startKg: 30 });
  await liftFirst(page, NAME);
  await startWorkout(page);
  await doneSet(page);
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();

  // 다음 날 내려받는다 — 설정 칸에 내가 만든 운동
  await page.clock.setSystemTime(new Date('2026-11-19T18:00:00+09:00'));
  await page.reload();
  await tab(page, '내 정보');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '내 데이터 내려받기' }).click(),
  ]);
  const file = join(out, 'customlift-backup.json');
  await download.saveAs(file);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  const defs = saved['설정'].customExercises || [];
  check(defs.length === 1 && defs[0].name === NAME && defs[0].baseId === 'seated-cable-row', '파일의 내가 만든 운동: ' + JSON.stringify(defs));
  const id = defs[0].id;
  check(saved['운동기록'].some((day) => day.sets.some((set) => set.exerciseId === id)), '파일의 기록에 그 운동이 없습니다');

  // 전부 지우고 되찾는다 — 기록은 그 이름으로, 내 정보 · 종목 추가에도 다시
  await wipeAndRestore(page, file);
  await tab(page, '기록');
  check((await page.locator('.history-row').first().textContent()).includes(NAME), '되찾은 기록: ' + await page.locator('.history-row').first().textContent());
  await tab(page, '내 정보');
  check((await page.locator('.custom-list').textContent()).includes(NAME), '되찾았는데 내가 만든 운동이 없습니다');
  await tab(page, '오늘');
  await openAddLift(page);
  await page.locator('dialog input[type=search]').fill('와이드');
  check(await page.locator('dialog .add-lift-row', { hasText: NAME }).count() === 1, '되찾은 운동이 종목 추가에 없습니다');
  await page.locator('dialog .modal-close').click();

  // 정의가 없는 예전 파일 — 그래도 불러오고, 그 기록은 "지운 운동"(이름 없는 id가 화면에 나오거나 멈추지 않는다)
  const old = JSON.parse(JSON.stringify(saved));
  delete old['설정'].customExercises;
  const oldFile = join(out, 'customlift-backup-old.json');
  await writeFile(oldFile, JSON.stringify(old));
  await wipeAndRestore(page, oldFile);
  await tab(page, '기록');
  const row = (await page.locator('.history-row').first().textContent()).replace(/\s+/g, ' ');
  check(row.includes('지운 운동') && !row.includes('custom-'), '정의 없는 기록 줄: ' + row);
  await page.locator('.history-row').first().click();
  check((await page.locator('dialog .history-lift b').first().textContent()).trim() === '지운 운동', '그날 기록: ' + await page.locator('dialog').textContent());
  await shot('1-missing');
  await page.locator('dialog .modal-close').click();
  await tab(page, '내 정보');
  check(await page.locator('.custom-list').count() === 0, '정의가 없는데 내가 만든 운동 카드가 있습니다');
}

/**
 * 브라우저로 앱을 실제로 눌러 보는 테스트의 공통 부분.
 *
 * 엔진 테스트(npm test)는 계산이 맞는지 본다. 여기서는 사람이 누르는 길이
 * 끊기지 않는지 본다 — 버튼이 화면에 있는지, 누르면 다음 화면이 나오는지.
 *
 * 서버 없는 빌드(prototype/dist)를 띄워서 돈다. 서버 주소를 넣고 빌드한
 * dist는 로그인 화면이 먼저 나와서 이 테스트들이 맞지 않는다.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// E2E_DIST로 다른 빌드를 띄울 수 있다 — 고치기 전 빌드에서 테스트가 실제로 실패하는지 볼 때
export const DIST = resolve(process.env.E2E_DIST || fileURLToPath(new URL('../dist/', import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/** dist를 띄운다. 빈 포트를 알아서 잡는다. */
export async function serve() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    const file = resolve(join(DIST, path.endsWith('/') ? path + 'index.html' : path));
    if (file !== DIST && !file.startsWith(DIST + sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((done) => server.close(done)),
  };
}

/** 이 저장소는 playwright를 의존성으로 두지 않는다. 깔려 있는 것을 찾아 쓴다. */
export async function chromium() {
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright', '/opt/node22/lib/node_modules/playwright/index.mjs'];
  for (const name of tries.filter(Boolean)) {
    try {
      return (await import(name)).chromium;
    } catch { /* 다음 후보 */ }
  }
  throw new Error('playwright를 찾지 못했습니다. PLAYWRIGHT_MODULE에 경로를 넣어 주세요.');
}

/**
 * 앱이 스스로 하는 뒤로 이동을 센다 — window.__historyPending · window.__dialogClosing.
 *
 * 앱은 닫을 층(창 · 다른 탭 · 설정 단계)이 없어지면 뒤로가기 가드를 history.back()으로 거둔다(app.js syncBackGuard).
 * 창을 닫을 때는 두 번 늦게 온다 — dialog.close()의 close 이벤트가 나중에 오고, 그 처리(다시 그리기)에서 history.back()을
 * 부르고, 그 이동도 나중에 popstate로 끝난다. 그 사이에 시험이 page.goto · reload를 하면 두 이동이 부딪혀 하나가
 * 취소된다(onetap: 창을 닫자마자 ?go=start로 가다 net::ERR_ABORTED, 화면은 옛 오늘 화면 그대로). 그래서 둘 다 세어 두고,
 * 시험이 이동하기 전에 끝나기를 기다린다(settleHistory).
 */
export const TRACK_HISTORY = () => {
  window.__historyPending = 0;
  window.__dialogClosing = 0;
  const back = History.prototype.back;
  History.prototype.back = function (...args) {
    window.__historyPending += 1;
    return back.apply(this, args);
  };
  window.addEventListener('popstate', () => { window.__historyPending = Math.max(0, window.__historyPending - 1); }, true);
  // 열린 창을 닫을 때만 close 이벤트가 온다. 붙잡는 쪽(capture)이라 앱의 close 처리보다 먼저 줄지만, 기다리는 쪽은
  // 이벤트 처리가 다 끝난 뒤에야 다시 보므로 그 처리가 부른 history.back()까지 센 다음이다
  const close = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.close = function (...args) {
    if (this.open) window.__dialogClosing += 1;
    return close.apply(this, args);
  };
  window.addEventListener('close', (event) => {
    if (event.target instanceof HTMLDialogElement) window.__dialogClosing = Math.max(0, window.__dialogClosing - 1);
  }, true);
  // 뒤로 이동이 걸린 채 떠났다가 bfcache로 돌아오면 그 이동은 이미 없다
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) { window.__historyPending = 0; window.__dialogClosing = 0; }
  });
};

/**
 * 앱이 시작한 뒤로 이동(창 닫기 → history.back)이 다 끝날 때까지 — 시험이 page.goto · reload를 하기 전에(run.mjs가 감싼다).
 * 기다리는 동안 문서가 바뀌면(앱의 이동이 다른 문서로 갔다) 기다릴 것이 없다.
 */
export async function settleHistory(page) {
  try {
    await page.waitForFunction(() => !window.__historyPending && !window.__dialogClosing);
  } catch (err) {
    if (!/Execution context was destroyed|navigation|Target page, context or browser has been closed/i.test(String(err && err.message))) throw err;
  }
}

/**
 * 들은 말을 적는다 — window.__said. 코치 목소리(coachVoice.js)는 이 배열이 있으면 말할 때마다
 * 거기에 적는다. 기기 음성합성도 가짜로 바꿔 둔다(소리를 내지 않고 적기만).
 */
export const FAKE_SPEECH = () => {
  window.__said = [];
  const voices = [{ name: 'Test Korean', lang: 'ko-KR', localService: true, default: true, voiceURI: 'test-ko' }];
  const synth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    getVoices: () => voices,
    speak(utterance) {
      window.__said.push(utterance.text);
      synth.speaking = true;
      setTimeout(() => {
        synth.speaking = false;
        if (typeof utterance.onend === 'function') utterance.onend({ type: 'end' });
      }, 30);
    },
    cancel() { synth.speaking = false; },
    pause() {}, resume() {},
    addEventListener() {}, removeEventListener() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; this.lang = 'ko-KR'; };
};

/**
 * 처음 설정 지금 장 — 'account' · 'goal' · 'me' · 'consent' · 'weight' · 'ready'. 앱(탭 · PT 화면)이면 null.
 * 처음 설정은 목표 → 경력 · 일수 · 성별 → 동의 → 체중(선택) → 준비됐습니다 순서다.
 */
export async function obStep(page) {
  await page.waitForSelector('.onboarding-head, .tabbar [role="tab"]:visible, #focus:not([hidden])');
  return page.evaluate(() => document.querySelector('.onboarding-head')?.dataset.step || null);
}

/** 동의 장에서 — consent: 'all'이면 "선택 항목 보기"를 펼쳐 선택(알림 포함)까지 켠다. press면 주 버튼. */
async function consentStep(page, { consent = 'required', press = true } = {}) {
  await page.waitForSelector('.consent-line');
  if (consent === 'all') {
    if (await page.locator('.consent-more[aria-expanded="false"]').count()) await page.locator('.consent-more').click();
    const toggles = page.locator('.consent-card .consent-toggle');
    for (let i = 0; i < await toggles.count(); i += 1) {
      if (await toggles.nth(i).getAttribute('aria-pressed') !== 'true') await toggles.nth(i).click();
    }
  }
  if (press) await page.locator('.wizard-nav .primary').click();
}

/**
 * 처음 설정을 장마다 넘긴다 — until 장에 닿으면 멈추고 그 장 이름을 돌려준다(없으면 앱까지).
 * goal: 목표 카드 data-persona(cut · bulk · strength · crossfit · strength-cut, 기본은 그대로 근육 키우기),
 * level · sex · days: 경력 · 성별 · 일수, consent: 동의 장에서 'required' | 'all', weight: 체중 칸에 넣을 값,
 * start: 준비됐습니다에서 첫 운동 시작(기본은 나중에 하겠습니다).
 */
export async function walkWizard(page, { until = null, goal, level = '중급', sex = '남성', days = 4, consent = 'required', weight, start = false } = {}) {
  for (let guard = 0; guard < 12; guard += 1) {
    const step = await obStep(page);
    if (!step || step === until) return step;
    const before = await page.evaluate(() => document.querySelector('.onboarding-head')?.dataset.step + '|' + (document.querySelector('.onboarding-head h2')?.textContent || ''));
    if (step === 'goal') {
      if (goal) await page.locator(`.goal-persona[data-persona="${goal}"]`).click();
      await page.locator('.wizard-nav .primary').click();
    } else if (step === 'me') {
      await pickMe(page, { level, sex, days });
      await page.locator('.wizard-nav .primary').click();
    } else if (step === 'consent') {
      await consentStep(page, { consent });
    } else if (step === 'weight') {
      if (weight != null) await page.locator('#bw').fill(String(weight));
      await page.locator('.wizard-nav .primary').click();
    } else if (step === 'ready') {
      const later = page.locator('.ready-later');
      if (!start && await later.count()) await later.click();
      else await page.locator('.ready-go').click();
    } else {
      throw new Error('처음 설정에서 넘기지 못하는 장입니다: ' + step);
    }
    await page.waitForFunction((was) => {
      const head = document.querySelector('.onboarding-head');
      return !head || (head.dataset.step + '|' + (head.querySelector('h2')?.textContent || '')) !== was;
    }, before);
  }
  throw new Error('처음 설정이 끝나지 않습니다');
}

/**
 * 동의 장까지 넘기고(목표는 그대로 · 경력 · 성별 · 일수는 고른다) 동의한다.
 * consent: 'required'면 필수만, 'all'이면 "선택 항목 보기"를 펼쳐 선택(알림 포함)까지 켠다.
 * press: false면 주 버튼은 누르지 않는다(그 화면에서 더 할 것이 있을 때).
 * goal · level · sex · days는 앞 장에서 고를 것(walkWizard와 같다).
 */
export async function agreeConsent(page, { consent = 'required', press = true, ...picks } = {}) {
  await walkWizard(page, { ...picks, until: 'consent' });
  await consentStep(page, { consent, press });
}

/**
 * 처음 설정을 끝까지 넘긴다 — 목표 → 경력 · 일수 · 성별 → 동의 → 체중 → 준비됐습니다 › 나중에 하겠습니다(오늘 화면).
 *
 * 경력 · 성별은 직접 골라야 넘어가므로 level · sex로 고른다. days는 시험들이 4일(상체 · 하체 번갈아)을
 * 기준으로 짜여 있어 4가 기본이다 — 앱의 기본값(3일)은 onboard60 · onboard가 본다.
 */
export async function onboard(page, { consent = 'required', level = '중급', sex = '남성', days = 4, goal } = {}) {
  await finishWizard(page, { consent, level, sex, days, goal });
}

/** 지금 장부터 끝까지 — 백업으로 기록을 들였으면 준비됐습니다 없이 바로 오늘 화면이다(start: true면 첫 운동 시작). */
export async function finishWizard(page, { level = '중급', sex = '남성', days = 4, start = false, consent = 'required', goal, weight } = {}) {
  await walkWizard(page, { level, sex, days, start, consent, goal, weight });
  await page.waitForSelector('.tabbar [role="tab"], #focus:not([hidden])');
}

const LEVEL_CHIP = { 초보: '처음입니다', 중급: '6개월~2년', 고급: '2년 이상', 전문가: '전문가' };

/** "몇 가지만 알려 주세요"(경력 · 일수 · 성별) — 경력 · 성별을 아직 안 골랐으면 고르고, days를 주면 그 일수로. */
export async function pickMe(page, { level = '중급', sex = '남성', days } = {}) {
  const levelRow = page.locator('.ob-q').first();
  if (await levelRow.locator('.segmented button[aria-pressed="true"]').count() === 0) {
    if (level === '전문가' && await page.locator('.level-more[aria-expanded="false"]').count()) await page.locator('.level-more').click();
    await levelRow.locator('.segmented button', { hasText: LEVEL_CHIP[level] || level }).click();
  }
  const male = page.locator('.segmented button', { hasText: sex });
  if (await male.getAttribute('aria-pressed') !== 'true') await male.click();
  if (days) {
    const want = page.locator('.ob-days .segmented button', { hasText: new RegExp(`^${days}일$`) });
    if (!await want.count()) await page.locator('.days-more').click();
    if (await want.getAttribute('aria-pressed') !== 'true') await want.click();
  }
}

/** 아래 탭 하나를 누른다. */
export async function tab(page, label) {
  await page.locator('.tabbar [role="tab"]', { hasText: label }).click();
}

/**
 * 저장소를 비운다 — 앱이 떠 있는 채로 비우면 다음 이동 때 앱이 닫히며 자기 상태를 다시 적는다
 * (그러면 가끔 비운 것이 되살아나 시험이 흔들린다). 그래서 앱이 없는 같은 주소의 파일로 먼저 옮겨
 * 앱을 닫고(이때 저장이 끝난다) 그다음에 비운다. 부른 뒤에는 page.goto(url)로 앱을 연다.
 */
export async function freshStorage(page, url) {
  await page.goto(new URL('manifest.webmanifest', url).href);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
}

/** 내 정보 › 헬스장 */
export async function gymTab(page) {
  await tab(page, '내 정보');
  await page.locator('.me-sections button', { hasText: '헬스장' }).click();
}

/** 조건이 참이 될 때까지. 실패하면 무엇을 기다렸는지 말한다. */
export function check(ok, message) {
  if (!ok) throw new Error(message);
}

/** 화면을 끈 것처럼(다른 앱으로 간 것처럼) — PT는 여기서 멈춘다. */
export async function setVisible(page, visible) {
  await page.evaluate((on) => {
    Object.defineProperty(document, 'visibilityState', { value: on ? 'visible' : 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: !on, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visible);
}

/** 내 정보 › 코치에서 PT를 고르고 오늘 화면으로 돌아온다. */
export async function choosePt(page) {
  await tab(page, '내 정보');
  await page.locator('.coach-settings .coach-mode', { hasText: 'PT' }).click();
  await tab(page, '오늘');
}

/**
 * 오늘 › 자세히 보기 — 세트 · 무게 · 줄마다 ⋯ · 순서 바꾸기 · 편집 · 다른 날 바꾸기가 여기 있다.
 * 고른 쪽을 기억하므로 이미 펼쳐져 있으면 그대로 둔다.
 */
export async function todayDetail(page) {
  const toggle = page.locator('.today-more');
  if (await toggle.count() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}

/**
 * 오늘 조정(몸 상태 · 아픈 데 · 시간 · 혼자/PT 넷)을 연다 — 오늘 제목 아래 "약 52분 · 혼자 · 바꾸기 ›"(바꾼 게 있으면 시작 버튼 위
 * "오늘 … 바꾸기" 줄도 같은 창). 고르기만 하는 창이다 — 닫으려면 .start-go(확인) 또는 .modal-close.
 */
export async function adjustToday(page) {
  const line = page.locator('.start-dock .today-adjust');
  if (await line.count()) await line.first().click();
  else await page.locator('button.today-plan').click();
  await page.waitForSelector('dialog[open] .start-go');
}

/**
 * 오늘 몸 상태를 고른다(오늘 조정 창) — 'good' 좋아요 · 'ok' 보통 · 'low' 별로예요. 고르고 창을 닫는다.
 */
export async function setFeel(page, feel) {
  const label = { good: '좋아요', ok: '보통', low: '별로예요' }[feel];
  if (!label) throw new Error('몸 상태가 이상합니다: ' + feel);
  await adjustToday(page);
  await page.locator('dialog[open] .segmented button', { hasText: label }).first().click();
  await page.locator('dialog[open] .start-go').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

/**
 * 운동 시작 — 누르면 바로 시작한다(묻는 창이 없다). feel을 주면 그 몸 상태를 먼저 고른다(setFeel). 이어서 하기도 같은 버튼.
 */
export async function begin(page, feel) {
  if (feel) await setFeel(page, feel);
  await page.locator('.start-cta').click();
}

/**
 * PT 집중 화면이 지금 무엇을 보여 주는가 — 앱 안의 상태는 밖에서 못 보므로
 * 화면에 뜬 것으로 읽는다.
 */
export async function focusPhase(page) {
  return page.evaluate(() => {
    const host = document.getElementById('focus');
    if (!host || host.hidden) {
      // 마무리 스트레칭은 집중 화면이 아니라 보통 화면에 뜬다
      return document.querySelector('.session-head h2')?.textContent === '마무리 스트레칭' ? 'cool' : null;
    }
    if (host.querySelector('.focus-feels')) return 'ask';
    // 멈춰도 같은 화면이다 — 멈췄는지는 data-paused로 읽는다
    if (host.dataset.paused === '1') return 'paused';
    // 앱이 지금 단계를 data-phase로 적는다(prep · warm · count · rest · ready(세트 준비 — 곧 저절로 세거나 "시작"을 기다림) · done(다 함)).
    // 없으면(예전 빌드) 화면에 뜬 것으로
    if (host.dataset.phase) return host.dataset.phase;
    if (host.querySelector('#focus-prep-left')) return 'prep';
    if (host.querySelector('#focus-rest-time')) return 'rest';
    if (/워밍업 \d/.test(host.querySelector('.focus-what')?.textContent || '')) return 'warm';
    if (host.querySelector('#focus-num')) return 'count';
    return 'other';
  });
}

/**
 * 오늘 ✓한 워밍업 수 — 저장된 오늘 것(todayExtras.warmDone)에서. PT는 집중 화면 하나뿐이라(예전 목록 화면의 워밍업 줄이 없다)
 * 화면 대신 기록을 본다. 자세히를 펼치면 #focus .focus-warm-row.done으로도 보인다.
 */
export async function warmChecks(page) {
  return page.evaluate(() => {
    const extras = (JSON.parse(localStorage.getItem('volume-coach.proto.state') || '{}').settings || {}).todayExtras || {};
    return Object.values(extras.warmDone || {}).reduce((sum, list) => sum + (list || []).filter(Boolean).length, 0);
  });
}

/** 가짜 시계를 조금씩 돌리며 집중 화면이 그 단계가 될 때까지. */
export async function runUntil(page, phases, { stepMs = 1000, maxMs = 300000 } = {}) {
  const want = [].concat(phases);
  for (let spent = 0; spent <= maxMs; spent += stepMs) {
    const now = await focusPhase(page);
    if (want.includes(now)) return now;
    await page.clock.runFor(stepMs);
  }
  throw new Error(`${maxMs / 1000}초를 돌려도 ${want.join('/')} 단계가 안 나왔습니다 (지금 ${await focusPhase(page)})`);
}

/** 운동 시작 — 혼자 모드는 몸 풀기 카드가 먼저 뜬다. 종목을 보려는 시험은 "몸 풀기 건너뛰기"로 넘긴다. */
export async function startWorkout(page) {
  await begin(page);
  if (await page.locator('.warm-skip').count()) await page.locator('.warm-skip').click();
}

/** 쉬는 동안 운동 설명 · 세트 중 동작 그림 끄기 — 오래 돌리는 PT 테스트에서 가짜 시계가 동작 그림을 프레임마다 그리느라 느려진다. */
export async function restGuideOff(page) {
  await tab(page, '내 정보');
  // 소리 설정은 PT(또는 소리 켜기)일 때만 보인다 — 잠깐 PT로 바꿔 끄고, 원래 방식으로 돌린다
  const modes = page.locator('.coach-settings .coach-mode');
  const was = await modes.evaluateAll((buttons) => buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true'));
  await page.locator('.coach-settings .coach-mode', { hasText: 'PT' }).click();
  await page.locator('.list-label:has-text("쉬는 동안 운동 설명") ~ .segmented').first().locator('button', { hasText: '끄기' }).click();
  await page.locator('.list-label:has-text("세트 중 동작 그림") ~ .segmented').first().locator('button', { hasText: '끄기' }).click();
  if (was >= 0) await modes.nth(was).click();
  await tab(page, '오늘');
}

/** 혼자 운동 화면 — 쉬는 중이면 "바로 다음 세트"로 휴식을 끝낸다(다른 화면이면 아래 휴식 막대의 건너뛰기). 쉬는 중이 아니면 그대로. */
export async function skipRest(page) {
  const now = page.locator('#solo-stage .rest-now');
  if (await now.count()) { await now.click(); return true; }
  const bar = page.locator('#rest-host .rest-skip', { hasText: '건너뛰기' });
  if (await bar.count() && await bar.isVisible()) { await bar.click(); return true; }
  return false;
}

/** 혼자 운동 화면 — 지금 세트 완료. 쉬는 중이면 휴식부터 끝낸다. */
export async function doneSet(page) {
  await skipRest(page);
  await page.locator('.now-done').click();
}

/** 혼자 운동 화면의 "자세히 보기 ›"(세트 표 · 워밍업 · 세트 더하기) — 닫혀 있으면 연다. */
export async function openDetail(page) {
  const toggle = page.locator('#solo-stage .detail-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}

/** 혼자 운동 화면의 ⋯에서 하나 고른다(다른 운동으로 바꾸기 · 아픈 데가 있어요 · 이 운동 설정 · 운동 끝내기 …). */
export async function stageMenu(page, label) {
  await page.locator('#solo-stage .stage-more').click();
  await page.locator('dialog .menu-row', { hasText: label }).click();
}

/*
 * PT 집중 화면 — 혼자 운동 화면과 같은 틀: 아래에 채운 버튼 하나(.focus-go)와 일시정지 Ⅱ,
 * 나머지(다른 운동으로 바꾸기 · PT 설정(빠르기 · 화면 켜 두기) · 주머니 모드 · PT 끄기 · 워밍업 빼기 · 건너뛰기 · 아픈 데 · 운동 끝내기)는 ⋯에.
 * 세트 고치기는 이름 아래 세트 띠의 칸을 누른다(끝의 "＋"는 한 세트 더, 워밍업 중에는 "워밍업 1/2"도) — 준비 중 · 쉬는 동안 · 워밍업 사이에만.
 */

/** PT 화면의 ⋯에서 하나 고른다. */
export async function ptMenu(page, label) {
  await page.locator('#focus .focus-menu').click();
  await page.locator('dialog .menu-row', { hasText: label }).click();
}

/** PT 화면 아래의 채운 버튼(바로 시작 · 세트 완료 · 다음 세트 시작 · 다음 워밍업 · ▶ 계속 …). text를 주면 그 글자가 든 버튼인지 본다. */
export async function ptGo(page, text) {
  const go = page.locator('#focus .focus-go');
  if (text) {
    const now = await go.textContent();
    check(now.includes(text), `PT 버튼이 "${text}"가 아니라 "${now}"입니다`);
  }
  await go.click();
}

/** 몸 풀기 · 워밍업 건너뛰기(⋯). */
export const skipPrep = (page) => ptMenu(page, '몸 풀기 건너뛰기');
export const skipWarm = (page) => ptMenu(page, '워밍업 건너뛰기');

/** PT 일시정지(버튼 옆 Ⅱ). */
export const ptPause = (page) => page.locator('#focus .focus-pause').click();

/** PT 화면의 "자세히 보기 ›"(다음 할 것 · 워밍업 목록 · 세 줄 · 방금 적은 세트 · 세트 칸) — 닫혀 있으면 연다. 고른 쪽을 기억한다. */
export async function ptDetail(page) {
  const toggle = page.locator('#focus .focus-detail-toggle');
  if (await toggle.count() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}

/**
 * 운동 화면(PT #focus · 혼자 #solo-stage)의 세트 띠 — 칸마다 상태(done · now · next · skipped)와 숫자.
 * { states: 'done now next', now: 지금 칸 번호(1부터, 없으면 0), total: 칸 수, texts: ['50×6', …], label: '2세트 / 3세트' }
 */
export async function setChips(page, root = '#focus') {
  return page.evaluate((scope) => {
    const strip = document.querySelector(scope + ' .set-chips');
    if (!strip) return null;
    const chips = [...strip.querySelectorAll('.set-chip')];
    const state = (chip) => ['done', 'now', 'next', 'skipped'].find((name) => chip.classList.contains(name)) || '';
    const now = chips.findIndex((chip) => state(chip) === 'now') + 1;
    return {
      states: chips.map(state).join(' '), now, total: chips.length,
      texts: chips.map((chip) => chip.textContent.replace(/\s+/g, '')),
      label: now ? now + '세트 / ' + chips.length + '세트' : '',
    };
  }, root);
}

/**
 * PT 화면의 세트 고치기(무게 · 개수 · − 세트 · + 세트)를 연다 — 세트 띠가 곧 고치는 곳이다: 지금 칸(없으면 첫 남은 칸 · 끝낸 칸)을
 * 누르면 그 세트가 골라진 채로 열린다. 자세히에는 "세트 고치기" 단추가 따로 없다.
 */
export async function ptSetsEdit(page) {
  for (const sel of ['#focus .set-chips button.set-chip.now', '#focus .set-chips button.set-chip.next', '#focus .set-chips button.set-chip.done']) {
    const chip = page.locator(sel).first();
    if (await chip.count()) { await chip.click(); await page.locator('#focus .pt-sets').waitFor(); return; }
  }
  throw new Error('누를 세트 칸이 없습니다(세는 중이거나 띠가 없습니다)');
}

/** PT 화면에서 글자 하나 — 없으면 ''(기다리지 않는다). 예: focusText(page, '.focus-pos') → "다음 운동" */
export function focusText(page, selector) {
  return page.evaluate((sel) => document.querySelector('#focus ' + sel)?.textContent || '', selector);
}

/**
 * 서킷 카드의 "방식 고르기" — 시트에서 이름이 name으로 시작하는 줄을 고른다(하고 쉬기 · 시간 안에 최대한 · 빨리 끝내기 · 1분마다 ·
 * 한 바퀴마다 늘리기 · 긴 목록 한 번에). 이미 지금 것이면 시트만 닫는다. 카드의 방식 줄을 돌려준다.
 */
export async function pickCircuitFormat(page, name) {
  await page.locator('.circuit-card .circuit-pick-open').click();
  const sheet = page.locator('dialog[open] .circuit-pick-list');
  await sheet.waitFor();
  const rows = sheet.locator('button.circuit-pick-row');
  const count = await rows.count();
  let target = null;
  for (let at = 0; at < count; at += 1) {
    const label = ((await rows.nth(at).locator('.name').textContent()) || '').replace('지금', '').trim();
    if (label.startsWith(name)) { target = rows.nth(at); break; }
  }
  if (!target) throw new Error('방식 고르기에 ' + name + ' 줄이 없습니다');
  if (await target.getAttribute('aria-current') === 'true') await page.locator('dialog[open] .modal-close').first().click();
  else await target.click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await page.locator('.circuit-card').waitFor();
  return ((await page.locator('.circuit-format').textContent()) || '').trim();
}

/**
 * 내 정보 › 프로그램 › 운동 횟수 · 목표 바꾸기 › 자세히 — 이번 과정 목표(블록 유형) · 평소 반복 스타일이 여기 있다(누르면 바로 바뀐다).
 * 창을 연 채로 돌아온다. 닫으려면 dialog[open] .modal-close.
 */
export async function openGoalDetails(page) {
  await tab(page, '내 정보');
  const sections = page.locator('.me-sections button', { hasText: '설정' });
  if (await sections.count() && await sections.getAttribute('aria-pressed') !== 'true') await sections.click();
  await page.locator('.program-basics').click();
  const more = page.locator('dialog[open] .plan-more-toggle');
  await more.waitFor();
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  await page.locator('dialog[open] .plan-more').waitFor();
}

/**
 * 서킷 카드의 길이 · 강도 한 줄("45분 · 강도 기본 · 바꾸기 ›")을 펴서 원래 버튼(30 · 45 · 60분, 기본 · 빡세게)이 보이게 한다.
 * 이미 펴져 있으면 그대로.
 */
export async function openCircuitChoices(page) {
  const row = page.locator('.circuit-card .circuit-choices-toggle');
  if (await row.count() && await row.getAttribute('aria-expanded') !== 'true') await row.click();
  await page.locator('.circuit-card .circuit-length').waitFor();
}

/**
 * 고정폭 글꼴로 그린 한글 라벨 — 보이는 것 중 글꼴이 고정폭인데, 숫자 · 단위(kg · 세트 · 회 · 분 …)를 빼도 한글 낱말이 남는 것.
 * 고정폭은 숫자 · 시계 · 무게에만 쓴다(한글 라벨은 본문 글꼴). 원판 계산 줄(.plates, "20kg + 한쪽 10")은 무게라 뺀다.
 * 찾은 것을 "태그.클래스: 글" 목록으로 돌려준다(없으면 빈 목록).
 */
export async function monoKorean(page) {
  return page.evaluate(() => {
    const out = [];
    for (const node of document.querySelectorAll('body *')) {
      if (node.closest('script, style, svg, canvas, .plates')) continue;
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (!/mono/i.test(cs.fontFamily.split(',')[0])) continue;
      let own = '';
      for (const child of node.childNodes) if (child.nodeType === 3) own += child.textContent;
      own = own.replace(/\s+/g, ' ').trim();
      if (!own) continue;
      const words = own.replace(/kg|lb|kcal|cm/gi, '').replace(/세트|회|분|초|번|개|주차|주|일|바퀴|점|칸|명|톤|년|월|시간|시/g, '')
        .replace(/[0-9.,:×x/~+\-–%()·\s→←›‹✓]/g, '');
      if (!/[가-힣]/.test(words)) continue;
      const cls = typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\s+/).join('.') : '';
      out.push(node.tagName.toLowerCase() + cls + ': ' + own.slice(0, 40));
    }
    return [...new Set(out)];
  });
}

/**
 * PT 화면에서 오늘 화면으로 나간다 — "‹ 목록"은 운동 안의 목록 창을 띄우고, 나가는 길은 그 창 맨 아래 "오늘 화면으로 나가기".
 * PT는 멈춰 두고 나간다(막 시작하고 아무것도 안 했으면 시작을 없던 일로).
 */
export async function leaveFocus(page) {
  await page.locator('#focus .focus-back').click();
  await page.locator('dialog[open] .focus-list-leave').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

/** 혼자 운동 화면에서 오늘 화면으로 — PT와 같다: "‹ 목록"은 운동 안의 목록 창, 나가는 길은 그 창 맨 아래 "오늘 화면으로 나가기". */
export async function leaveSolo(page) {
  await page.locator('#solo-stage .stage-back').click();
  await page.locator('dialog[open] .focus-list-leave').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

/* ── 운동 직접 추가하기 ─────────────────────────── */

/** 오늘 목록 맨 아래 "＋ 운동 추가"로 운동 추가 창을 연다(간단히 · 자세히 둘 다 목록 맨 아래에 있다). */
export async function openAddLift(page) {
  await page.locator('#screen .add-lift-open').first().click();
  await page.locator('dialog[open] input[type=search]').waitFor();
}

/**
 * 운동 추가에서 운동을 직접 만들어 오늘 목록에 넣는다 — 이름으로 찾기 → "‘이름’ 직접 추가하기" → (혹시 이 운동인가요? → 아니요)
 * → 1/2 이름 → 2/2 비슷한 운동(base 이름으로 찾아 고른다) → 확인(처음 무게를 물으면 startKg) → 오늘 운동에 넣기.
 */
export async function addCustomLift(page, { name, base, startKg } = {}) {
  await openAddLift(page);
  await page.locator('dialog[open] input[type=search]').fill(name);
  await page.locator('dialog[open] .custom-create').click();
  if (await page.locator('dialog[open] .custom-new').count()) await page.locator('dialog[open] .custom-new').click();
  await page.locator('dialog[open] .custom-next').click();
  await page.locator('dialog[open] .custom-base-search').fill(base);
  await page.locator('dialog[open] .add-lift-row', { hasText: new RegExp('^' + base) }).first().click();
  if (startKg != null && await page.locator('dialog[open] .custom-start').count()) await page.locator('dialog[open] .custom-start').fill(String(startKg));
  await page.locator('dialog[open] .custom-save').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

/** 오늘 › 자세히 목록에서 그 운동을 맨 앞으로(시작 전) — ⋯ › 맨 앞으로 */
export async function liftFirst(page, name) {
  await todayDetail(page);
  const row = page.locator('.plan-row', { has: page.locator('.name', { hasText: name }) }).first();
  await row.locator('.row-menu').click();
  await page.locator('dialog[open] .menu-row', { hasText: /맨 앞으로|이것부터 하기/ }).click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

/** 같은 화면을 390 밝게 · 390 어둡게 · 360 밝게 세 장 — 이름 뒤에 -390 · -390-dark · -360 */
export async function threeShots(page, shot, name) {
  await shot(name + '-390');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(name + '-390-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 360, height: 640 });
  await shot(name + '-360');
  await page.setViewportSize({ width: 390, height: 844 });
}

/**
 * 요소 하나만 찍는다 — 리그 카드는 서버 답(조 표 · 점수)이 늦게 오면 통째로 다시 그려진다. 찍는 사이에 바뀌면
 * Playwright가 "Element is not attached"로 멈추므로, 다시 그려진 새 요소를 찾아 몇 번 더 찍는다.
 */
export async function elementShot(locator, path) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await locator.scrollIntoViewIfNeeded();
      await locator.screenshot({ path });
      return;
    } catch (error) {
      if (attempt >= 4 || !/not attached|detached/i.test(String(error && error.message))) throw error;
      await locator.page().waitForTimeout(200);
    }
  }
}

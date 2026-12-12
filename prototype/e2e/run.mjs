/**
 * 브라우저 테스트 실행기.
 *
 *   node prototype/build.mjs && node prototype/e2e/run.mjs          전부
 *   node prototype/e2e/run.mjs foodlog                              이름에 foodlog가 든 것만
 *
 * 각 테스트는 `이름.e2e.mjs`에서 `export default async function (t)`로
 * 만든다. t에는 page(폰 크기 · 한국어 · 가짜 음성), url, shot(이름), out(파일을 둘 폴더)이 있다.
 * 찍은 화면은 E2E_OUT(없으면 임시 폴더)에 남는다.
 */
import { readdir, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, FAKE_SPEECH, TRACK_HISTORY, chromium, serve, settleHistory } from './lib.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = process.env.E2E_OUT || join(tmpdir(), 'volume-coach-e2e');
const filters = process.argv.slice(2);

const html = await readFile(join(DIST, 'index.html'), 'utf8');
if (/__VOLUME_COACH_SERVER__=\{/.test(html)) {
  console.error('dist에 서버 주소가 들어 있습니다. 서버 없이 다시 빌드하세요: node prototype/build.mjs');
  process.exit(2);
}

const files = (await readdir(HERE))
  .filter((name) => name.endsWith('.e2e.mjs'))
  .filter((name) => filters.length === 0 || filters.some((f) => name.includes(f)))
  .sort();
await mkdir(OUT, { recursive: true });

/*
 * 입체 시연은 앱이 들고 가는 vendor/three.min.js를 쓴다. 테스트는 기본으로 그 파일을 막아 평면으로 돌고,
 * E2E_THREE에 three.min.js(r128) 경로(보통 prototype/vendor/three.min.js)를 주면 그걸로 답하고 WebGL을 소프트웨어로 켠다.
 */
const three = process.env.E2E_THREE ? await readFile(process.env.E2E_THREE) : null;
const gl = three ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];

/*
 * 가짜 시계를 안 거는 시험도 날짜는 정해 둔다 — 실제 날짜로 돌면 그날에 따라 화면이 달라진다(올해 · 지난달 돌아보기는
 * 12월 26일 ~ 1월 7일 · 매달 1 ~ 7일에만 기록 탭 맨 위에 뜬다). 앱에 시험용 스위치를 두지 않고, 실행기가 Playwright 시계를
 * 이 날에 걸고 바로 흐르게 둔다(resume — 시간은 실제처럼 간다). 시계를 직접 거는 시험(page.clock.install)은 그대로 둔다.
 */
const DEFAULT_TIME = new Date('2026-10-14T10:00:00+09:00');

const server = await serve();
/*
 * 실제 사용자처럼 연다. localhost로 열면 앱이 만드는 사람용 판(소개 글 · 시나리오 ·
 * 가짜 지난 기록)으로 뜬다. 다른 이름(volume.test)을 같은 서버에 붙여서 연다.
 */
const port = new URL(server.url).port;
const browser = await (await chromium()).launch({ args: [`--host-resolver-rules=MAP volume.test 127.0.0.1`, ...gl] });
const appUrl = process.env.E2E_DEV ? server.url : `http://volume.test:${port}/`;
let failed = 0;

for (const name of files) {
  const label = name.replace('.e2e.mjs', '');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul',
  });
  await context.addInitScript(FAKE_SPEECH);
  await context.addInitScript(TRACK_HISTORY);
  /*
   * three.js는 앱이 직접 들고 간다(vendor/three.min.js). 테스트는 기본으로 그 파일을 막아 평면 그림으로 돈다 —
   * 소프트웨어 3D는 느려서 오래 도는 PT 테스트가 시간 안에 못 끝난다. E2E_THREE를 주면 3D로 연다.
   */
  await context.route('**/vendor/three.min.js', (route) => (three
    ? route.fulfill({ body: three, contentType: 'text/javascript; charset=utf-8' })
    : route.abort()));
  const page = await context.newPage();
  // 시험이 이동하기 전에 앱이 걸어 둔 뒤로 이동(창을 닫으며 거두는 뒤로가기 가드)이 끝나기를 기다린다 — 둘이 부딪히면
  // 시험의 이동이 취소된다(lib.mjs TRACK_HISTORY)
  for (const method of ['goto', 'reload']) {
    const original = page[method].bind(page);
    page[method] = async (...args) => {
      await settleHistory(page);
      return original(...args);
    };
  }
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const t = {
    page, context, url: appUrl, out: OUT,
    shot: (what) => page.screenshot({ path: join(OUT, `${label}-${what}.png`) }),
  };
  const started = Date.now();
  try {
    if (!/clock\.install\(/.test(await readFile(join(HERE, name), 'utf8'))) {
      await page.clock.install({ time: DEFAULT_TIME });
      await page.clock.resume();
    }
    const run = (await import(join(HERE, name))).default;
    await Promise.race([
      run(t),
      new Promise((_, reject) => setTimeout(() => reject(new Error('90초 안에 끝나지 않았습니다')), 90000)),
    ]);
    if (errors.length) throw new Error('페이지 오류: ' + errors.join(' | '));
    console.log(`ok   ${label} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  } catch (err) {
    failed += 1;
    await page.screenshot({ path: join(OUT, `${label}-FAILED.png`) }).catch(() => {});
    console.log(`FAIL ${label}: ${err.message.split('\n')[0]}`);
    if (process.env.E2E_VERBOSE) console.log(String(err.stack || err.message).split('\n').slice(0, 12).join('\n'));
  }
  await context.close();
}

await browser.close();
await server.close();
console.log(`${files.length - failed}/${files.length} 통과 · 화면: ${OUT}`);
process.exit(failed ? 1 : 0);

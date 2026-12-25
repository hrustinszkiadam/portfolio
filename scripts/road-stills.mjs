/*
 * Takes the pictures of the road that stand in for the world (journey.tsx):
 * each stop, day and night, one wide and one upright master.
 *
 *   node scripts/road-stills.mjs [url]
 *
 * Needs cwebp and Chrome (CHROME=path for another one). Run it again when the
 * world's looks change.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const SITE = process.argv[2] ?? 'http://localhost:5173/';
const CHROME =
  process.env.CHROME ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = fileURLToPath(new URL('../src/assets/road/', import.meta.url));
/* wide enough to be cropped, never stretched, on most screens of its kind */
const MASTERS = [
  { name: 'wide', width: 2592, height: 1080, dpr: 1, stored: [1920, 800] },
  { name: 'tall', width: 810, height: 1080, dpr: 2, stored: [1170, 1560] },
];
/* where each stop is scrolled to; 0 is the end of the turn, 5 the lake */
const STOPS = [
  'scrollTo(0, innerHeight * 1.3 + 2)',
  ...['about', 'projects', 'tools', 'contact'].map(
    (id) => `document.getElementById('${id}').scrollIntoView()`,
  ),
  'scrollTo(0, document.documentElement.scrollHeight)',
];

async function launch(profile) {
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--enable-gpu',
      '--hide-scrollbars',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const port = await new Promise((resolve, reject) => {
    let said = '';
    chrome.on('error', reject);
    chrome.on('exit', () => reject(new Error(`Chrome quit: ${said}`)));
    chrome.stderr.on('data', (data) => {
      said += data;
      const found = /DevTools listening on ws:\/\/[^:]+:(\d+)/.exec(said);
      if (found) resolve(found[1]);
    });
  });
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(
    targets.find(({ type }) => type === 'page').webSocketDebuggerUrl,
  );
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });
  const waiting = new Map();
  let sent = 0;
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    waiting.get(id)?.(error, result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++sent, (error, result) =>
        error
          ? reject(new Error(`${method}: ${error.message}`))
          : resolve(result),
      );
      socket.send(JSON.stringify({ id: sent, method, params }));
    });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw new Error(exceptionDetails.exception.description);
    return result.value;
  };
  const close = async () => {
    const quit = new Promise((resolve) => chrome.once('exit', resolve));
    socket.close();
    chrome.kill();
    await quit;
  };
  return { send, run, close };
}

async function until(run, expression) {
  for (let i = 0; i < 300; i++) {
    if (await run(expression)) return;
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${expression}`);
}

async function capture(shots, { name, width, height, dpr, stored }, theme) {
  const profile = mkdtempSync(join(tmpdir(), 'road-stills-'));
  const { send, run, close } = await launch(profile);
  try {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dpr,
      mobile: false,
    });
    /* he stands square at each stop and the camera does not breathe */
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await send('Network.setCookie', { name: 'theme', value: theme, url: SITE });
    await send('Page.navigate', { url: SITE });
    await until(run, `document.readyState === 'complete'`);
    await sleep(1500);
    await run(`document.documentElement.style.scrollBehavior = 'auto'`);
    for (const [stop, scroll] of STOPS.entries()) {
      await run(scroll);
      await until(run, `!!document.querySelector('.journey[data-painted]')`);
      await sleep(1500);
      const at =
        5 *
        (await run(
          `+document.querySelector('.walked').style.getPropertyValue('--share')`,
        ));
      if (Math.abs(at - stop) > 0.05)
        throw new Error(`wanted stop ${stop}, got ${at}`);
      /* nothing but the world: no text, bar or pins */
      await run(`document.head.insertAdjacentHTML('beforeend',
        '<style id="bare">body * { visibility: hidden !important; transition: none !important } .view canvas { visibility: visible !important }</style>')`);
      await sleep(200);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await run(`document.getElementById('bare').remove()`);
      const png = join(shots, `${name}-${theme}-${stop}.png`);
      writeFileSync(png, Buffer.from(data, 'base64'));
      const webp = join(OUT, `still-${name}-${theme}-${stop}.webp`);
      execFileSync('cwebp', [
        '-quiet',
        '-q',
        '70',
        '-resize',
        ...stored.map(String),
        png,
        '-o',
        webp,
      ]);
      console.log(webp);
    }
  } finally {
    await close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

const shots = mkdtempSync(join(tmpdir(), 'road-shots-'));
mkdirSync(OUT, { recursive: true });
try {
  for (const master of MASTERS)
    for (const theme of ['day', 'night']) await capture(shots, master, theme);
} finally {
  rmSync(shots, { recursive: true, force: true });
}

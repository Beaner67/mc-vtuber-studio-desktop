const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { checkMouthSettings } = require('./mouth-settings-smoke.cjs');

async function launchWithGraphics(dir) {
  const softwareGL = ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'];
  // Virtual Macs expose different graphics backends from the Linux Xvfb runner.
  const backends = process.platform === 'darwin'
    ? [[], ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'], softwareGL]
    : [softwareGL];
  for (const flags of backends) {
    const app = await electron.launch({
      executablePath: process.env.STUDIO_APP,
      args: ['--user-data-dir=' + dir, '--use-fake-device-for-media-stream', ...flags],
      env: { ...process.env, PORT: '0', DATA_DIR: path.join(dir, 'relay') },
    });
    try {
      const page = await app.firstWindow();
      page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
      await page.waitForFunction(() => document.querySelector('#scene') &&
        (!document.querySelector('#opening') || document.querySelector('#opening.failed')), null, { polling: 100 });
      const error = await page.locator('#opening.failed').allTextContents();
      if (!error.length) return { app, page, hasGraphics: true };
      if (!error[0].includes('WebGL')) throw new Error(error[0]);
      console.error('WebGL unavailable on runner with', flags);
      if (flags === backends.at(-1) && process.env.GITHUB_ACTIONS === 'true' &&
        process.platform === 'darwin' && process.arch === 'x64') return { app, page, hasGraphics: false };
    } catch (error) {
      await app.close();
      throw error;
    }
    await app.close();
  }
  throw new Error('No working WebGL backend on the runner');
}

test('packaged studio opens, uses capture devices and closes its relay', { timeout: 180000 }, async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-package-'));
  let app;
  try {
    const ready = await launchWithGraphics(dir);
    app = ready.app;
    const page = ready.page;
    const origin = new URL(page.url()).origin;
    assert.equal((await (await fetch(origin + '/api/config')).json()).appVersion, require('./package.json').version);
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    const tracks = await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      try { return stream.getTracks().map(track => [track.kind, track.readyState]).sort(); }
      finally { stream.getTracks().forEach(track => track.stop()); }
    });
    assert.deepEqual(tracks, [['audio', 'live'], ['video', 'live']]);
    await t.test('avatar renders and tracking starts from the dock', {
      skip: ready.hasGraphics ? false : 'The hosted Intel Mac exposes no working WebGL2 device',
    }, async () => {
      await page.locator('#asset-name').filter({ hasText: 'Default' }).waitFor();
      assert.equal(await page.locator('.window-actions').isVisible(), true);
      await checkMouthSettings(page);
      await page.getByRole('button', { name: 'Start microphone', exact: true }).click();
      await page.getByRole('button', { name: 'Stop microphone', exact: true }).click();
      await page.locator('#webcam-toggle-btn').click();
      await page.waitForFunction(() => document.querySelector('#webcam-toggle-label').textContent.toLowerCase().includes('stop'), null, { timeout: 90000 });
      await page.locator('#webcam-toggle-btn').click();
    });
    const closed = page.waitForEvent('close');
    const closeWindow = ready.hasGraphics ? page.locator('[data-window="close"]').click() :
      page.evaluate(() => window.studioWindow.postMessage('close'));
    await closeWindow.catch(error => {
      // Closing the app can end the browser protocol before it acknowledges the click.
      if (!page.isClosed()) throw error;
    });
    await closed;
    await app.close();
    app = null;
    await assert.rejects(fetch(origin + '/api/health'));
  } finally {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

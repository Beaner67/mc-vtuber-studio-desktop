const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

test('packaged studio renders, uses capture devices and closes its relay', { timeout: 180000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-package-'));
  let app;
  try {
    app = await electron.launch({
      executablePath: process.argv[2] || process.env.STUDIO_APP,
      args: ['--user-data-dir=' + dir, '--use-fake-device-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      env: { ...process.env, PORT: '0', DATA_DIR: path.join(dir, 'relay') },
    });
    const page = await app.firstWindow();
    page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
    await page.locator('#opening').waitFor({ state: 'detached' });
    await page.locator('#asset-name').filter({ hasText: 'Default' }).waitFor();
    const origin = new URL(page.url()).origin;
    assert.equal(await page.locator('.window-actions').isVisible(), true);
    assert.equal((await (await fetch(origin + '/api/config')).json()).appVersion, require('./package.json').version);
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    await page.getByRole('button', { name: 'Start microphone', exact: true }).click();
    await page.getByRole('button', { name: 'Stop microphone', exact: true }).click();
    await page.locator('#webcam-toggle-btn').click();
    await page.waitForFunction(() => document.querySelector('#webcam-toggle-label').textContent.toLowerCase().includes('stop'), null, { timeout: 90000 });
    await page.locator('#webcam-toggle-btn').click();
    const closed = page.waitForEvent('close');
    await page.locator('[data-window="close"]').click();
    await closed;
    await app.close();
    app = null;
    await assert.rejects(fetch(origin + '/api/health'));
  } finally {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

test('Rust relay serves the studio and syncs a local OBS overlay', { timeout: 15000 }, async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'vtuber-relay-'));
  const binary = process.env.STUDIO_EXE || path.resolve('target/release/mc-vtuber-studio' + (process.platform === 'win32' ? '.exe' : ''));
  const relay = spawn(binary, ['--relay'], { env: { ...process.env, PORT: '0', DATA_DIR: data }, windowsHide: true });
  const sockets = [];
  try {
    const lines = createInterface({ input: relay.stdout });
    const [line] = await Promise.race([once(lines, 'line'), once(relay, 'exit').then(([code]) => {
      throw new Error(`Relay exited with code ${code}`);
    })]);
    const origin = new URL(line.replace('Studio: ', '')).origin;
    const html = await (await fetch(origin)).text();
    assert.match(html, /id="scene"/);
    const icon = await fetch(origin + '/studio.svg');
    assert.equal(icon.status, 200);
    assert.equal(icon.headers.get('content-type'), 'image/svg+xml');
    assert.match(await icon.text(), /<svg\b/);
    assert.equal(await (await fetch(origin + '/overlay')).text(), html);
    assert.equal((await fetch(origin + '/api/config', { headers: { Via: 'proxy' } })).status, 403);

    const control = new WebSocket(origin + '/ws?role=control');
    sockets.push(control);
    await once(control, 'open');
    const response = await fetch(origin + '/api/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"camera":{"preset":"head"}}',
    });
    assert.equal(response.status, 200);
    const overlay = new WebSocket(origin + '/ws?role=overlay');
    sockets.push(overlay);
    const [initial] = await once(overlay, 'message');
    assert.equal(JSON.parse(initial.data).state.camera.preset, 'head');
    const nextPose = once(overlay, 'message');
    control.send(JSON.stringify({ type: 'pose', face: { headYaw: 0.2 } }));
    const [pose] = await nextPose;
    assert.equal(JSON.parse(pose.data).face.headYaw, 0.2);
  } finally {
    for (const socket of sockets) socket.close();
    if (relay.pid && relay.exitCode === null && relay.signalCode === null) {
      const closed = once(relay, 'exit');
      relay.kill();
      await closed;
    }
    await rm(data, { recursive: true, force: true });
  }
});

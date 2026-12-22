import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';

const PORT = 5391;
let server;

before(async () => {
  server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) } });
  await new Promise((done, fail) => {
    server.stdout.once('data', done);
    server.once('exit', code => fail(new Error(`server exited with ${code}`)));
  });
});
after(() => server.kill());

// node:http sends the path untouched (fetch would normalise it).
const status = path => new Promise((done, fail) => {
  request({ port: PORT, path }, res => { res.resume(); done(res.statusCode); }).on('error', fail).end();
});

test('serves the app files', async () => {
  for (const path of ['/', '/?x=1', '/index.html', '/styles.css', '/favicon.svg', '/src/app.js', '/data/climate.json', '/data/airports.json']) {
    assert.equal(await status(path), 200, path);
  }
});

test('does not serve the rest of the repository', async () => {
  for (const path of ['/.git/HEAD', '/package.json', '/scripts/serve.mjs', '/Dockerfile', '/src/../package.json', '/src/%2e%2e/%2e%2e/etc/passwd', '/src']) {
    assert.equal(await status(path), 404, path);
  }
});

test('survives a malformed URL', async () => {
  assert.equal(await status('/%E0%A4%A'), 400);
  assert.equal(await status('//'), 400);
  assert.equal(await status('/'), 200);
});

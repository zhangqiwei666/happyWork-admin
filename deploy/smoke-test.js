// Controlled deployment check. Only test-owned user/files are removed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, userModel } = require('../src/db');
const { generateToken } = require('../src/utils/jwt');
const base = 'https://aiballs.cn/miniapp';
const statePath = path.resolve(__dirname, '../data/deployment-smoke.json');
async function api(route, token, options = {}) {
  const response = await fetch(base + route, {
    ...options,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...options.headers },
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, body: await response.json() };
}
async function main() {
  if (process.argv[2] === 'after-restart') {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal((await api('/api/user/profile', state.token)).status, 401);
    assert.equal((await api('/api/auth/check', state.token)).body.data.isLogin, false);
    assert.equal((await fetch(base + state.url)).status, 200);
    const user = userModel.findById(state.id);
    assert.equal(user.openid, state.openid);
    assert.ok(state.openid.startsWith('deployment_smoke_'));
    db.prepare('DELETE FROM users WHERE id = ? AND openid = ?').run(state.id, state.openid);
    db.prepare('DELETE FROM revoked_tokens WHERE token_hash = ?').run(crypto.createHash('sha256').update(state.token).digest('hex'));
    assert.match(state.filename, /^mood-\d+-\d+\.png$/);
    fs.unlinkSync(path.resolve(__dirname, '../public/uploads', state.filename));
    fs.unlinkSync(statePath);
    console.log('PASS: restart preserves uploaded image, user data and token revocation; smoke data cleaned.');
    db.close();
    return;
  }
  assert.equal((await api('/api/user/profile')).status, 401);
  assert.equal((await api('/api/auth/wx-login', null, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mockOpenid: 'must_not_allow_production_mock' }) })).status, 400);
  const openid = 'deployment_smoke_' + crypto.randomUUID();
  const user = userModel.create({ openid, nickname: '部署验收临时用户' });
  const token = generateToken({ userId: user.id, openid });
  assert.equal((await api('/api/user/profile', token)).body.data.id, user.id);
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  const form = new FormData();
  form.append('file', new Blob([image], { type: 'image/png' }), 'smoke.png');
  const upload = await api('/api/upload/image', token, { method: 'POST', body: form });
  assert.equal(upload.body.code, 200);
  assert.equal((await fetch(base + upload.body.data.url)).status, 200);
  assert.equal((await api('/api/auth/logout', token, { method: 'POST' })).body.code, 0);
  assert.equal((await api('/api/user/profile', token)).status, 401);
  fs.writeFileSync(statePath, JSON.stringify({ id: user.id, openid, token, url: upload.body.data.url, filename: upload.body.data.filename }), { mode: 0o600 });
  console.log('PASS: HTTPS authentication, upload, public image access, logout and production mock-login rejection.');
  db.close();
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

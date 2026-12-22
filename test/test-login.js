const assert = require('node:assert/strict');
const http = require('node:http');
const config = require('../src/config');
const { db } = require('../src/db');

function api(method, route, body, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: 'localhost', port: 3000, path: route, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    }, res => {
      let text = ''; res.on('data', chunk => text += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
    });
    req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
async function runLoginTests() {
  const savedFetch = global.fetch;
  const savedSecret = config.wechat.appSecret;
  const savedMock = config.wechat.allowMockLogin;
  config.wechat.appSecret = 'test-secret';
  let response = { openid: 'login_regression_user', session_key: 'server-only-key' };
  let phoneFails = false;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('/cgi-bin/token')) return { ok: true, json: async () => ({ access_token: 'test-access', expires_in: 7200 }) };
    if (url.includes('getuserphonenumber')) return { ok: true, json: async () => phoneFails ? { errcode: 40029 } : ({ errcode: 0, phone_info: { phoneNumber: '13800138000' } }) };
    return { ok: true, json: async () => response };
  };
  try {
    assert.equal((await api('POST', '/api/auth/wx-login', {})).status, 400);
    assert.equal((await api('POST', '/api/auth/wx-login', { code: {} })).status, 400);
    assert.equal((await api('POST', '/api/auth/wx-login', { code: 'c', userInfo: null })).status, 400);
    let result = await api('POST', '/api/auth/wx-login', { loginCode: 'first-code' });
    assert.equal(result.status, 200); assert.equal(result.body.code, 0);
    assert.equal(result.body.data.isNewUser, true);
    assert.ok(result.body.data.token);
    assert.ok(!JSON.stringify(result.body).includes('server-only-key'));
    const first = result.body.data;
    result = await api('POST', '/api/auth/wx-login', { code: 'next-code', phoneCode: 'phone-code' });
    assert.equal(result.body.data.isNewUser, false);
    assert.equal(result.body.data.userInfo.id, first.userInfo.id);
    assert.equal(result.body.data.phone, '13800138000');
    assert.ok(calls.some(c => c.options && c.options.body === JSON.stringify({ code: 'phone-code' })));
    phoneFails = true;
    assert.equal((await api('POST', '/api/auth/wx-login', { code: 'fresh-code', phoneCode: 'expired-phone-code' })).status, 400);
    phoneFails = false;
    assert.equal((await api('GET', '/api/auth/check', undefined, first.token)).body.data.isLogin, true);
    const secondToken = result.body.data.token;
    assert.notEqual(first.token, secondToken, '同一秒签发的登录凭证也必须不同');
    assert.equal((await api('POST', '/api/auth/logout', undefined, first.token)).status, 200);
    assert.equal((await api('GET', '/api/user/profile', undefined, first.token)).status, 401);
    assert.equal((await api('GET', '/api/auth/check', undefined, first.token)).body.data.isLogin, false);
    assert.equal((await api('POST', '/api/auth/logout', undefined, first.token)).status, 401);
    assert.equal((await api('POST', '/api/auth/logout')).status, 401);
    assert.equal((await api('GET', '/api/user/profile', undefined, secondToken)).status, 200, '退出一个会话不影响其他会话');
    const savedRevocation = db.prepare('SELECT * FROM revoked_tokens').get();
    assert.equal(savedRevocation.token_hash.length, 64);
    assert.notEqual(savedRevocation.token_hash, first.token);
    const jwtPath = require.resolve('../src/utils/jwt');
    delete require.cache[jwtPath];
    assert.equal(require(jwtPath).verifyToken(first.token), null, '重新加载模块仍然识别已撤销凭证');
    const renewed = await api('POST', '/api/auth/wx-login', { code: 'login-after-logout' });
    assert.equal((await api('GET', '/api/user/profile', undefined, renewed.body.data.token)).status, 200);
    assert.equal((await api('GET', '/api/user/profile', undefined, 'bad-token')).status, 401);
    response = { errcode: 40029, errmsg: 'invalid code' };
    result = await api('POST', '/api/auth/wx-login', { code: 'expired-code' });
    assert.equal(result.status, 400); assert.equal(result.body.code, 40029);
    response = {};
    assert.equal((await api('POST', '/api/auth/wx-login', { code: 'broken-response' })).status, 502);
    response = { openid: 'login_regression_user', session_key: 'server-only-key' };
    db.prepare('UPDATE users SET status = 0 WHERE id = ?').run(first.userInfo.id);
    assert.equal((await api('POST', '/api/auth/wx-login', { code: 'blocked-code' })).status, 403);
    config.wechat.allowMockLogin = false;
    assert.equal((await api('POST', '/api/auth/wx-login', { mockOpenid: 'forged-user' })).status, 400);
    global.fetch = async () => { throw new Error('connection refused'); };
    assert.equal((await api('POST', '/api/auth/wx-login', { code: 'network-failure' })).status, 502);
    config.wechat.appSecret = '';
    assert.equal((await api('POST', '/api/auth/wx-login', { code: 'missing-config' })).status, 503);
    await testMiniProgram();
    testRevocationPersistence();
    console.log('PASS: 微信登录注册、重复登录、手机号、鉴权、错误处理及前端登录回归测试');
  } finally {
    global.fetch = savedFetch; config.wechat.appSecret = savedSecret; config.wechat.allowMockLogin = savedMock;
  }
}
function testRevocationPersistence() {
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'miniapp-logout-'));
  const database = path.join(dir, 'test.db');
  const env = { ...process.env, DB_PATH: database, JWT_SECRET: 'logout-persistence-test' };
  try {
    const output = execFileSync(process.execPath, ['-e', `
      const { generateToken, verifyToken, revokeToken } = require('./src/utils/jwt');
      const token = generateToken({ userId: 1 });
      revokeToken(token, verifyToken(token).exp);
      require('./src/db').db.close();
      console.log(token);
    `], { cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    const token = output.trim().split(/\r?\n/).pop();
    execFileSync(process.execPath, ['-e', `
      const assert = require('node:assert/strict');
      const { verifyToken } = require('./src/utils/jwt');
      assert.equal(verifyToken(process.env.REVOKED_TEST_TOKEN), null);
      require('./src/db').db.close();
    `], { cwd: path.resolve(__dirname, '..'), env: { ...env, REVOKED_TEST_TOKEN: token }, stdio: ['pipe', 'pipe', 'pipe'] });
  } finally {
    if (fs.existsSync(database)) fs.unlinkSync(database);
    fs.rmdirSync(dir);
  }
}
async function testMiniProgram() {
  const oldWx = global.wx; const oldGetApp = global.getApp;
  const storage = new Map(); const app = { globalData: {} };
  let requests = 0; let mode = 'success';
  global.getApp = () => app;
  global.wx = {
    showLoading() {}, hideLoading() {}, showToast() {}, showModal() {},
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    login: options => options.success({ code: 'wx-code' }),
    request(options) {
      requests++;
      if (mode === 'offline') return options.fail({ errMsg: 'offline' });
      if (mode === 'expired') return options.success({ statusCode: 200, data: { code: 401 } });
      if (options.url.endsWith('/logout')) {
        assert.equal(options.method, 'POST');
        assert.equal(options.header.Authorization, 'Bearer client-token');
      }
      options.success({ statusCode: 200, data: { code: 0, data: options.url.endsWith('/check') ?
        { isLogin: true, userInfo: { nickname: '回归用户' } } :
        { token: 'client-token', userInfo: { nickname: '回归用户' } } } });
    },
  };
  try {
    const auth = require('../miniprogram-example/utils/auth');
    const request = require('../miniprogram-example/utils/request').request;
    const one = auth.wxLoginAction(); const two = auth.wxLoginAction();
    assert.equal(one, two); await one; assert.equal(requests, 1);
    assert.equal(storage.get('token'), 'client-token'); assert.equal(app.globalData.isLogin, true);
    assert.equal((await auth.checkLoginStatus()).isLogin, true);
    mode = 'offline'; await auth.checkLoginStatus(); assert.equal(storage.get('token'), 'client-token');
    mode = 'expired'; await assert.rejects(request({ url: '/private', silent: true }));
    assert.equal(storage.has('token'), false); assert.equal(app.globalData.isLogin, false);
    mode = 'success'; await auth.wxLoginAction();
    const beforeLogout = requests;
    const firstLogout = auth.logout(); const secondLogout = auth.logout();
    assert.equal(firstLogout, secondLogout);
    await firstLogout;
    assert.equal(requests, beforeLogout + 1);
    assert.equal(storage.has('token'), false); assert.equal(app.globalData.userInfo, null);
    await auth.wxLoginAction();
    mode = 'offline';
    await assert.rejects(auth.logout());
    assert.equal(storage.get('token'), 'client-token', '退出失败保留凭证，允许重试服务端撤销');
    assert.equal(app.globalData.isLogin, true);
    mode = 'expired';
    await auth.logout();
    assert.equal(storage.has('token'), false);
    const beforeEmptyLogout = requests;
    await auth.logout();
    assert.equal(requests, beforeEmptyLogout, '未登录退出无需网络请求');
  } finally { global.wx = oldWx; global.getApp = oldGetApp; }
}
module.exports = { runLoginTests };

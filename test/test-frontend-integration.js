const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// 模拟微信传输层，但真正调用 Express，验证封装与实际响应契约。
function send(options, body, success, fail) {
  const req = http.request(options, (res) => {
    let raw = '';
    res.on('data', (chunk) => raw += chunk);
    res.on('end', () => success(res.statusCode, raw));
  });
  req.on('error', fail);
  req.end(body);
}
async function runFrontendIntegrationTests() {
  const oldWx = global.wx; const oldGetApp = global.getApp;
  const app = { globalData: {} }; const storage = new Map();
  let uploadedFile;
  global.getApp = () => app;
  global.wx = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
    showToast() {}, showLoading() {}, hideLoading() {}, showModal() {},
    request(options) {
      const url = new URL(options.url);
      const method = options.method || 'GET';
      if (method === 'GET') {
        Object.entries(options.data || {}).forEach(([key, value]) => url.searchParams.set(key, value));
      }
      send({ hostname: 'localhost', port: 3000, path: url.pathname.replace(/^\/miniapp(?=\/)/, '') + url.search, method, headers: options.header },
        method === 'GET' ? undefined : JSON.stringify(options.data || {}),
        (statusCode, raw) => options.success({ statusCode, data: JSON.parse(raw) }), options.fail);
    },
    uploadFile(options) {
      assert.equal(options.name, 'file');
      assert.ok(!options.header['Content-Type']);
      const boundary = 'miniapp-integration-boundary';
      const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
      const body = Buffer.concat([
        Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="test.png"\r\nContent-Type: image/png\r\n\r\n'),
        image, Buffer.from('\r\n--' + boundary + '--\r\n'),
      ]);
      const url = new URL(options.url);
      send({ hostname: 'localhost', port: 3000, path: url.pathname.replace(/^\/miniapp(?=\/)/, ''), method: 'POST',
        headers: { ...options.header, 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Content-Length': body.length },
      }, body, (statusCode, data) => options.success({ statusCode, data }), options.fail);
    },
  };
  try {
    const { request } = require('../miniprogram-example/utils/request');
    const cards = require('../miniprogram-example/utils/cards');
    const user = require('../miniprogram-example/utils/user');
    const mood = require('../miniprogram-example/utils/mood');
    const upload = require('../miniprogram-example/utils/upload');
    const auth = require('../miniprogram-example/utils/auth');
    const login = await request({ url: '/api/auth/wx-login', method: 'POST', data: { mockOpenid: 'frontend_contract_user' } });
    storage.set('token', login.data.token); storage.set('userInfo', login.data.userInfo);
    app.globalData = { isLogin: true, userInfo: login.data.userInfo };
    assert.equal((await user.getProfile()).data.coins, 100);
    await user.updateProfile({ nickName: '接口联调用户' });
    assert.equal(storage.get('userInfo').nickname, '接口联调用户');
    assert.equal((await cards.getTodayCard()).data, null);
    const now = new Date();
    const dateStr = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('.');
    const draft = { clientId: 'frontend_contract_card', dateStr, weekDay: '星期二', moodId: 'chill', moodName: '放空摸鱼', moodEmoji: '☁️', note: '前后端接口联调' };
    const { data: { id } } = await cards.createCard(draft);
    assert.equal((await cards.createCard(draft)).data.id, id);
    assert.equal((await cards.getTodayCard()).data.id, id);
    assert.ok((await cards.getSquareCards(1, 20, 'chill')).data.list.some((card) => card.id === id));
    assert.equal((await cards.getCardDetail(id)).data.isOwner, true);
    const comment = await cards.addComment(id, { content: '联调评论' });
    assert.ok(comment.data.id.startsWith('m_'));
    const comments = await cards.getCardComments(id, 1, 20);
    assert.equal(comments.data.total, 1); assert.equal(comments.data.hasMore, false);
    assert.equal((await cards.toggleReaction(id, 'tea')).data.reactions.tea, 1);
    assert.equal((await cards.toggleReaction(id, 'tea')).data.reactions.tea, 0);
    assert.equal((await mood.getMoodCardDetail(id)).data.id, id);
    assert.ok((await mood.getMyMoodCards()).data.list.some((card) => card.id === id));
    const image = await upload.uploadImage('mock-local-image.png');
    uploadedFile = image.data.filename;
    assert.equal(image.code, 200); assert.ok(image.data.url.startsWith(require('../miniprogram-example/utils/request').BASE_URL + '/uploads/'));
    await user.updateProfile({ avatarUrl: image.data.url });
    assert.equal(app.globalData.userInfo.avatar_url, image.data.url);
    await auth.logout();
    assert.equal(storage.has('token'), false); assert.equal(app.globalData.isLogin, false);
    assert.equal((await cards.getCardDetail(id)).data.isOwner, false);
    assert.equal((await cards.getCardComments(id)).data.total, 1);
    await assert.rejects(cards.addComment(id, { content: '游客不应发布' }), (err) => err.code === 401);
    console.log('PASS: 前端封装真实 HTTP 联调（资料、卡片、分页、评论、互动、上传、退出与游客访问）');
  } finally {
    global.wx = oldWx; global.getApp = oldGetApp;
    // 仅删除本测试上传响应中明确返回的文件。
    if (uploadedFile && /^mood-[0-9]+-[0-9]+\.png$/.test(uploadedFile)) {
      fs.unlinkSync(path.resolve(__dirname, '../public/uploads', uploadedFile));
    }
  }
}
module.exports = { runFrontendIntegrationTests };

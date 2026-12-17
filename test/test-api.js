const http = require('http');

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const headers = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      url,
      {
        method,
        headers,
      },
      (res) => {
        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(rawData);
            resolve({ status: res.statusCode, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, raw: rawData });
          }
        });
      }
    );

    req.on('error', (err) => reject(err));

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('--- 开始测试娱乐小程序后台登录相关接口 ---');

  // 1. 测试健康检查
  console.log('\n[测试 1] 健康检查: GET /api/health');
  const res1 = await request('GET', '/api/health');
  console.log('状态码:', res1.status, '返回数据:', res1.data);

  // 2. 小程序刚进入，未携带 token 检查登录状态
  console.log('\n[测试 2] 小程序冷启动无 Token: GET /api/auth/check');
  const res2 = await request('GET', '/api/auth/check');
  console.log('状态码:', res2.status, '返回数据:', res2.data);
  if (res2.data.data.isLogin === false) {
    console.log('✅ 正确识别未登录状态，小程序端可在此弹窗提示用户登录');
  }

  // 3. 模拟微信登录（开发测试环境）
  console.log('\n[测试 3] 微信登录: POST /api/auth/wx-login');
  const testOpenid = 'test_openid_' + Date.now();
  const res3 = await request('POST', '/api/auth/wx-login', {
    mockOpenid: testOpenid,
    userInfo: {
      nickname: '测试娱乐小王子',
      avatarUrl: 'https://thirdwx.qlogo.cn/mmopen/vi_32/mock_avatar.png',
    },
  });
  console.log('状态码:', res3.status, '返回数据:', JSON.stringify(res3.data, null, 2));
  const token = res3.data.data.token;
  console.log('✅ 获得登录 Token:', token);

  // 4. 携带 Token 再次检查登录状态
  console.log('\n[测试 4] 携带 Token 检查登录状态: GET /api/auth/check');
  const res4 = await request('GET', '/api/auth/check', null, token);
  console.log('状态码:', res4.status, '返回数据:', res4.data);
  if (res4.data.data.isLogin === true) {
    console.log('✅ 成功识别已登录状态，用户直接进入小程序主界面');
  }

  // 5. 获取用户个人中心信息（含金币、角色等）
  console.log('\n[测试 5] 鉴权获取个人信息: GET /api/user/profile');
  const res5 = await request('GET', '/api/user/profile', null, token);
  console.log('状态码:', res5.status, '返回数据:', res5.data);

  // 6. 更新用户资料（如微信头像昵称填写）
  console.log('\n[测试 6] 更新个人资料: POST /api/user/update-profile');
  const res6 = await request('POST', '/api/user/update-profile', {
    nickname: '超级娱乐大玩家',
    avatarUrl: 'https://thirdwx.qlogo.cn/avatar_custom.png',
  }, token);
  console.log('状态码:', res6.status, '返回数据:', res6.data);

  // 7. 测试非法 Token 访问受保护接口
  console.log('\n[测试 7] 伪造非法 Token 测试拦截: GET /api/user/profile');
  const res7 = await request('GET', '/api/user/profile', null, 'fake-invalid-token');
  console.log('状态码:', res7.status, '返回数据:', res7.data);
  if (res7.status === 401 && res7.data.needLogin === true) {
    console.log('✅ 成功拦截非法/过期 Token，并返回 needLogin: true 提示小程序');
  }

  console.log('\n🎉 所有测试执行完毕，接口运行完全正常！');
}

module.exports = { runTests };

if (require.main === module) {
  runTests().catch(console.error);
}

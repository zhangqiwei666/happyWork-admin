const http = require('http');
// 测试使用内存数据库，不写入业务数据；模拟登录只对本测试进程开启。
process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'development';
process.env.WX_ALLOW_MOCK_LOGIN = 'true';
process.env.JWT_SECRET = 'automated-test-secret-only';
// 内容审核也使用本地响应，测试不调用真实微信接口。
global.fetch = async (url) => ({
  ok: true,
  json: async () => url.includes('/cgi-bin/token')
    ? { access_token: 'test-access-token', expires_in: 7200 }
    : url.includes('getuserphonenumber')
      ? { errcode: 0, phone_info: { phoneNumber: '13800138000' } }
      : { errcode: 0, result: { suggest: 'pass' } },
});
const app = require('../src/index');
const { runTests } = require('./test-api');
const { runMoodTests } = require('./test-mood');
const { runCardApiTests } = require('./test-card-share');
const { runLoginTests } = require('./test-login');
const { runFrontendIntegrationTests } = require('./test-frontend-integration');

const PORT = 3000;
const server = http.createServer(app);

server.listen(PORT, async () => {
  console.log(`[测试服务器] 已在端口 ${PORT} 启动，准备执行自动化测试集...`);

  try {
    await runLoginTests();
    await runFrontendIntegrationTests();
    console.log('\n==============================================');
    console.log('  1. 测试微信一键登录与鉴权流程 (test-api.js)');
    console.log('==============================================');
    await runTests();

    console.log('\n==============================================');
    console.log('  2. 测试心情记录与互动评论 (test-mood.js)');
    console.log('==============================================');
    await runMoodTests();

    console.log('\n==============================================');
    console.log('  3. 测试卡片分享/未登录查看/互动规范 (test-card-share.js)');
    console.log('==============================================');
    await runCardApiTests();

    console.log('\n==============================================');
    console.log('  🌟 全流程自动化测试全部成功通过！');
    console.log('==============================================');
  } catch (err) {
    console.error('测试运行异常:', err);
    process.exitCode = 1;
  } finally {
    server.close(() => {
      console.log('[测试服务器] 已平稳关闭。');
      process.exit();
    });
  }
});

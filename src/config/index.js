const path = require('path');
require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  host: process.env.HOST || '0.0.0.0',
  env: process.env.NODE_ENV || 'development',
  wechat: {
    appId: process.env.WX_APP_ID || 'wx9ac09b5759f2f287',
    appSecret: process.env.WX_APP_SECRET || '',
    allowMockLogin: process.env.WX_ALLOW_MOCK_LOGIN === 'true',
    // 微信 code2Session 官方接口
    code2SessionUrl: 'https://api.weixin.qq.com/sns/jscode2session',
  },
  jwt: {
    secret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : require('crypto').randomBytes(32).toString('hex')),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  db: {
    path: process.env.DB_PATH === ':memory:' ? ':memory:' : path.resolve(process.cwd(), process.env.DB_PATH || './data/app.db'),
  },
};

if (config.env === 'production' && !config.jwt.secret) {
  throw new Error('生产环境必须配置 JWT_SECRET');
}

module.exports = config;

const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const cardRoutes = require('./routes/cardRoutes');
const moodRoutes = require('./routes/moodRoutes');
const uploadRoutes = require('./routes/uploadRoutes');

const app = express();

// 基础中间件
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 静态文件托管（用于卡片配图与用户头像等上传资源）
app.use('/uploads', express.static(path.resolve(process.cwd(), 'public/uploads')));

// 请求简易访问日志
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`);
  });
  next();
});

// 健康检查接口
app.get('/api/health', (req, res) => {
  res.json({
    code: 0,
    msg: 'ok',
    status: 'ok',
    service: '娱乐小程序后台服务',
    time: new Date().toISOString(),
    wechatAppId: config.wechat.appId,
  });
});

// 业务路由
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/cards', cardRoutes);
app.use('/api/mood', moodRoutes);
app.use('/api/upload', uploadRoutes);

// 404 处理
app.use((req, res) => {
  res.status(404).json({
    code: 404,
    msg: '接口不存在: ' + req.originalUrl,
    message: '接口不存在: ' + req.originalUrl,
  });
});

// 全局异常处理
app.use((err, req, res, next) => {
  console.error('[ServerError]', err);
  res.status(err.status || 500).json({
    code: err.status || 500,
    msg: err.message || '服务器内部错误',
    message: err.message || '服务器内部错误',
  });
});

// 启动服务
if (require.main === module) {
  app.listen(config.port, config.host, () => {
    console.log('====================================================');
    console.log(` 🎮 娱乐小程序后台服务已就绪`);
    console.log(` 🚀 监听端口: http://localhost:${config.port}`);
    console.log(` 🔑 小程序 AppID: ${config.wechat.appId}`);
    console.log(` 📌 健康检查: GET  http://localhost:${config.port}/api/health`);
    console.log(` 🔐 登录接口: POST http://localhost:${config.port}/api/auth/wx-login`);
    console.log(` 👤 用户资料: GET  http://localhost:${config.port}/api/user/profile`);
    console.log(` 📝 上传卡片: POST http://localhost:${config.port}/api/cards`);
    console.log(` 🔍 卡片详情: GET  http://localhost:${config.port}/api/cards/:id`);
    console.log(` 💬 评论列表: GET  http://localhost:${config.port}/api/cards/:id/comments`);
    console.log(` ✍️ 发表评论: POST http://localhost:${config.port}/api/cards/:id/comments`);
    console.log(` 💕 轻度互动: POST http://localhost:${config.port}/api/cards/:id/reactions`);
    console.log('====================================================');
  });
}

module.exports = app;

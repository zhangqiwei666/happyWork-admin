const { verifyToken } = require('../utils/jwt');
const { userModel } = require('../db');

/**
 * 强制登录验证中间件
 * 未提供 token、token 无效或用户被封禁时返回 401
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.headers['x-token']) {
    token = req.headers['x-token'];
  }

  if (!token) {
    return res.status(401).json({
      code: 401,
      msg: '未登录，请先登录',
      message: '未登录，请先登录',
      needLogin: true,
    });
  }

  const decoded = verifyToken(token);
  if (!decoded || !decoded.userId) {
    return res.status(401).json({
      code: 401,
      msg: '登录态已失效或过期，请重新登录',
      message: '登录态已失效或过期，请重新登录',
      needLogin: true,
    });
  }

  const user = userModel.findById(decoded.userId);
  if (!user) {
    return res.status(401).json({
      code: 401,
      msg: '用户不存在，请重新登录',
      message: '用户不存在，请重新登录',
      needLogin: true,
    });
  }

  if (user.status !== 1) {
    return res.status(403).json({
      code: 403,
      msg: '该账号已被禁用，请联系管理员',
      message: '该账号已被禁用，请联系管理员',
    });
  }

  // 挂载到 req 对象供后续路由使用
  req.user = user;
  // 退出接口使用中间件已验证的凭证，不能由请求体指定要撤销的 Token。
  req.auth = { token, expiresAt: decoded.exp };
  next();
}

/**
 * 可选登录中间件
 * 用于无论是否登录都可以访问，但登录后能获取用户信息的接口（例如查看卡片详情、查看评论列表）
 * 注意：未携带 token 或 token 过期时正常 next()，绝对不要返回 401
 */
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.headers['x-token']) {
    token = req.headers['x-token'];
  }

  if (token) {
    const decoded = verifyToken(token);
    if (decoded && decoded.userId) {
      const user = userModel.findById(decoded.userId);
      if (user && user.status === 1) {
        req.user = user;
      }
    }
  }

  next();
}

module.exports = {
  requireAuth,
  optionalAuth,
};

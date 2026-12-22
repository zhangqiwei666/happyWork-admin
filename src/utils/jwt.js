const jwt = require('jsonwebtoken');
const config = require('../config');
const { createHash, randomUUID } = require('node:crypto');
const { db } = require('../db');

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

// 过期记录不再影响鉴权，每小时最多清理一次，避免随退出次数增长。
let nextCleanupAt = 0;
function cleanupRevokedTokens() {
  const now = Math.floor(Date.now() / 1000);
  if (now >= nextCleanupAt) {
    db.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?').run(now);
    nextCleanupAt = now + 3600;
  }
}

function revokeToken(token, expiresAt) {
  cleanupRevokedTokens();
  db.prepare('INSERT OR IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)')
    .run(tokenHash(token), expiresAt);
}

// 生成 JWT Token
function generateToken(payload) {
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
    jwtid: randomUUID(),
  });
}

// 验证 JWT Token
function verifyToken(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, config.jwt.secret);
  } catch (err) {
    return null;
  }
  // 数据库异常交给全局异常处理，不能误判为正常登录或成功退出。
  cleanupRevokedTokens();
  if (db.prepare('SELECT 1 FROM revoked_tokens WHERE token_hash = ? AND expires_at > ?')
    .get(tokenHash(token), Math.floor(Date.now() / 1000))) return null;
  return decoded;
}

module.exports = {
  generateToken,
  verifyToken,
  revokeToken,
};

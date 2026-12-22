const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

// 确保数据目录存在
const dbDir = path.dirname(config.db.path);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// 初始化数据库连接
const db = new DatabaseSync(config.db.path);

// 初始化数据表结构
function initDb() {
  db.exec(`
    -- 用户表
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      openid TEXT UNIQUE NOT NULL,
      unionid TEXT DEFAULT NULL,
      phone TEXT DEFAULT '',
      session_key TEXT DEFAULT NULL,
      nickname TEXT DEFAULT '解压旅人',
      avatar_url TEXT DEFAULT '',
      gender INTEGER DEFAULT 0,
      role TEXT DEFAULT 'user',
      status INTEGER DEFAULT 1,
      coins INTEGER DEFAULT 100,
      last_login_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_users_openid ON users(openid);

    -- 只保存已退出 Token 的摘要；重启服务后仍然生效。
    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expiry ON revoked_tokens(expires_at);

    -- 心情分享卡片表（全面兼容小程序 docs/card-share-api.md 规范）
    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,                   -- 随机不可猜测字符串，如 c_8f3a2b
      user_id INTEGER NOT NULL,              -- 对应 users.id
      client_id TEXT NOT NULL,               -- 客户端本地 id，用于幂等
      date_str TEXT NOT NULL,                -- 如 '2026.11.04'
      week_day TEXT NOT NULL,                -- 如 '星期三'
      mood_id TEXT NOT NULL,                 -- 如 'chill'
      mood_name TEXT NOT NULL,               -- 如 '放空摸鱼'
      mood_emoji TEXT NOT NULL,              -- 如 '☁️'
      mood_color TEXT DEFAULT '#13C2C2',     -- 如 '#13C2C2'
      mood_gradient TEXT DEFAULT '',         -- 渐变样式
      weather_id TEXT DEFAULT 'sunny',       -- 如 'sunny'
      weather_name TEXT NOT NULL,            -- 如 '晴空万里'
      weather_emoji TEXT NOT NULL,           -- 如 '☀️'
      weather_temp TEXT DEFAULT '25℃',       -- 如 '25℃'
      quote TEXT DEFAULT '',                 -- 治愈金句
      note TEXT DEFAULT '',                  -- 用户碎碎念 (<= 150 字)
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_user_client ON cards(user_id, client_id);
    CREATE INDEX IF NOT EXISTS idx_cards_user_id ON cards(user_id);
    CREATE INDEX IF NOT EXISTS idx_cards_created_at ON cards(created_at);

    -- 卡片评论表
    CREATE TABLE IF NOT EXISTS card_comments (
      id TEXT PRIMARY KEY,                   -- 评论 ID，如 m_1 或 cmt_xxx
      card_id TEXT NOT NULL,                 -- 关联 cards.id
      user_id INTEGER NOT NULL,              -- 评论人 user_id
      user_name TEXT NOT NULL,               -- 评论人昵称
      user_avatar TEXT DEFAULT '',           -- 评论人头像
      content TEXT NOT NULL,                 -- 评论内容
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (card_id) REFERENCES cards(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_card_comments_card_id ON card_comments(card_id);
    CREATE INDEX IF NOT EXISTS idx_card_comments_created_at ON card_comments(created_at);

    -- 卡片轻互动记录表（抱抱/甜茶/摸头/干杯）
    CREATE TABLE IF NOT EXISTS card_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,                    -- hug | tea | pet | cheer
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(card_id, user_id, type)
    );

    CREATE INDEX IF NOT EXISTS idx_reactions_card ON card_reactions(card_id);
  `);
  console.log('[Database] 数据库与数据表结构(users/cards/card_comments/card_reactions)初始化完成');
}

initDb();

// 时间友好格式化辅助函数：刚刚 / 10:25 / 11-03 21:40 / 2026-11-03
function formatRelativeTime(dateInput) {
  const date = new Date(dateInput);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) {
    return '刚刚';
  }
  if (diffSec < 3600) {
    return `${Math.floor(diffSec / 60)}分钟前`;
  }

  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (isToday) {
    return `${hours}:${minutes}`;
  }

  const isThisYear = date.getFullYear() === now.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  if (isThisYear) {
    return `${month}-${day} ${hours}:${minutes}`;
  }

  return `${date.getFullYear()}-${month}-${day} ${hours}:${minutes}`;
}

// 用户数据操作
const userModel = {
  findByOpenid(openid) {
    const stmt = db.prepare('SELECT * FROM users WHERE openid = ? LIMIT 1');
    return stmt.get(openid);
  },

  findById(id) {
    const stmt = db.prepare(`
      SELECT id, openid, unionid, phone, nickname, avatar_url, gender, role, status, coins,
             last_login_at, created_at, updated_at
      FROM users WHERE id = ? LIMIT 1
    `);
    return stmt.get(id);
  },

  create({ openid, unionid = null, phone = '', session_key = '', nickname = '解压旅人', avatar_url = '' }) {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO users (openid, unionid, phone, session_key, nickname, avatar_url, coins, last_login_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 100, ?, ?, ?)
    `);
    const result = stmt.run(openid, unionid, phone, session_key, nickname, avatar_url, now, now, now);
    return this.findById(Number(result.lastInsertRowid));
  },

  updateLogin(id, session_key, phone = null) {
    const now = new Date().toISOString();
    if (phone) {
      const stmt = db.prepare(`
        UPDATE users
        SET session_key = ?, phone = ?, last_login_at = ?, updated_at = ?
        WHERE id = ?
      `);
      stmt.run(session_key, phone, now, now, id);
    } else {
      const stmt = db.prepare(`
        UPDATE users
        SET session_key = ?, last_login_at = ?, updated_at = ?
        WHERE id = ?
      `);
      stmt.run(session_key, now, now, id);
    }
    return this.findById(id);
  },

  updateProfile(id, { nickname, avatar_url, gender }) {
    const currentUser = this.findById(id);
    if (!currentUser) return null;

    const newNickname = nickname !== undefined ? nickname : currentUser.nickname;
    const newAvatarUrl = avatar_url !== undefined ? avatar_url : currentUser.avatar_url;
    const newGender = gender !== undefined ? gender : currentUser.gender;
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      UPDATE users
      SET nickname = ?, avatar_url = ?, gender = ?, updated_at = ?
      WHERE id = ?
    `);
    stmt.run(newNickname, newAvatarUrl, newGender, now, id);
    return this.findById(id);
  },

  addCoins(id, amount) {
    const stmt = db.prepare(`UPDATE users SET coins = coins + ? WHERE id = ?`);
    stmt.run(amount, id);
    return this.findById(id);
  },
};

// 卡片数据操作
const cardModel = {
  // 生成不可猜测的随机短 ID，例如 c_8f3a2b9c
  generateId() {
    return 'c_' + crypto.randomBytes(4).toString('hex');
  },

  // 根据用户 ID 与 clientId 查询幂等卡片
  findByClientAndUser(clientId, userId) {
    const stmt = db.prepare('SELECT * FROM cards WHERE user_id = ? AND client_id = ? LIMIT 1');
    return stmt.get(userId, clientId);
  },

  // 创建心情卡片
  create({
    id,
    userId,
    clientId,
    dateStr,
    weekDay,
    moodId,
    moodName,
    moodEmoji,
    moodColor = '#13C2C2',
    moodGradient = '',
    weatherId = 'sunny',
    weatherName = '晴朗明媚',
    weatherEmoji = '☀️',
    weatherTemp = '25℃',
    quote = '',
    note = '',
  }) {
    const cardId = id || this.generateId();
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      INSERT INTO cards (
        id, user_id, client_id, date_str, week_day,
        mood_id, mood_name, mood_emoji, mood_color, mood_gradient,
        weather_id, weather_name, weather_emoji, weather_temp,
        quote, note, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      cardId,
      userId,
      clientId,
      dateStr,
      weekDay,
      moodId,
      moodName,
      moodEmoji,
      moodColor,
      moodGradient,
      weatherId,
      weatherName,
      weatherEmoji,
      weatherTemp,
      quote,
      note,
      now,
      now
    );

    return this.findById(cardId);
  },

  // 根据卡片 id 获取卡片基础记录
  findById(id) {
    const stmt = db.prepare('SELECT * FROM cards WHERE id = ? LIMIT 1');
    return stmt.get(id);
  },

  // 获取完整卡片详情（包含创作者信息、是否是作者、互动数、我的互动、评论数）
  getDetail(id, currentUserId = null) {
    const card = this.findById(id);
    if (!card) return null;

    const creator = userModel.findById(card.user_id) || {
      id: card.user_id,
      nickname: '解压旅人',
      avatar_url: '',
    };

    // 统计评论数
    const countStmt = db.prepare('SELECT COUNT(*) as total FROM card_comments WHERE card_id = ?');
    const commentCount = countStmt.get(id)?.total || 0;

    // 统计轻互动数 reactions: { hug, tea, pet, cheer }
    const reactions = { hug: 0, tea: 0, pet: 0, cheer: 0 };
    const reactionRows = db.prepare(`
      SELECT type, COUNT(*) as count
      FROM card_reactions
      WHERE card_id = ?
      GROUP BY type
    `).all(id);

    reactionRows.forEach((row) => {
      if (reactions[row.type] !== undefined) {
        reactions[row.type] = Number(row.count);
      }
    });

    // 查询当前登录用户的互动
    const myReactions = [];
    let isOwner = false;

    if (currentUserId) {
      isOwner = Number(currentUserId) === Number(card.user_id);
      const myRows = db.prepare(`
        SELECT type FROM card_reactions
        WHERE card_id = ? AND user_id = ?
      `).all(id, currentUserId);
      myRows.forEach((r) => myReactions.push(r.type));
    }

    return {
      id: card.id,
      dateStr: card.date_str,
      weekDay: card.week_day,
      moodId: card.mood_id,
      moodName: card.mood_name,
      moodEmoji: card.mood_emoji,
      moodColor: card.mood_color,
      moodGradient: card.mood_gradient,
      weatherId: card.weather_id,
      weatherName: card.weather_name,
      weatherEmoji: card.weather_emoji,
      weatherTemp: card.weather_temp,
      quote: card.quote,
      note: card.note,
      creator: {
        id: 'u_' + creator.id,
        nickName: creator.nickname,
        avatarUrl: creator.avatar_url,
      },
      isOwner,
      reactions,
      myReactions,
      commentCount,
      createdAt: card.created_at,
    };
  },

  // 获取用户今天最新的卡片
  findTodayCard(userId) {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const todayStr = `${y}.${m}.${d}`;

    const stmt = db.prepare(`
      SELECT * FROM cards
      WHERE user_id = ? AND date_str = ?
      ORDER BY created_at DESC LIMIT 1
    `);
    const card = stmt.get(userId, todayStr);
    if (!card) return null;
    return this.getDetail(card.id, userId);
  },

  // 获取某个用户的历史卡片列表
  findByUserId(userId, { page = 1, pageSize = 20 } = {}) {
    const offset = (page - 1) * pageSize;
    const stmt = db.prepare(`
      SELECT id FROM cards
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);
    const rows = stmt.all(userId, pageSize, offset);
    return rows.map((r) => this.getDetail(r.id, userId));
  },

  // 广场发现列表
  findSquareList({ page = 1, pageSize = 20, currentUserId = null, moodId = null } = {}) {
    const offset = (page - 1) * pageSize;
    let query = 'SELECT id FROM cards';
    const params = [];

    if (moodId) {
      query += ' WHERE mood_id = ?';
      params.push(moodId);
    }
    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(pageSize, offset);

    const rows = db.prepare(query).all(...params);
    return rows.map((r) => this.getDetail(r.id, currentUserId));
  },

  // 切换互动 (hug | tea | pet | cheer)
  toggleReaction(cardId, userId, type) {
    const checkStmt = db.prepare(`
      SELECT id FROM card_reactions
      WHERE card_id = ? AND user_id = ? AND type = ?
      LIMIT 1
    `);
    const existing = checkStmt.get(cardId, userId, type);

    if (existing) {
      db.prepare(`DELETE FROM card_reactions WHERE id = ?`).run(existing.id);
    } else {
      db.prepare(`
        INSERT INTO card_reactions (card_id, user_id, type)
        VALUES (?, ?, ?)
      `).run(cardId, userId, type);
    }

    // 重新获取该卡片统计和当前用户状态
    const reactions = { hug: 0, tea: 0, pet: 0, cheer: 0 };
    const reactionRows = db.prepare(`
      SELECT type, COUNT(*) as count
      FROM card_reactions
      WHERE card_id = ?
      GROUP BY type
    `).all(cardId);

    reactionRows.forEach((row) => {
      if (reactions[row.type] !== undefined) {
        reactions[row.type] = Number(row.count);
      }
    });

    const myReactions = [];
    const myRows = db.prepare(`
      SELECT type FROM card_reactions
      WHERE card_id = ? AND user_id = ?
    `).all(cardId, userId);
    myRows.forEach((r) => myReactions.push(r.type));

    return { reactions, myReactions };
  },
};

// 评论数据操作
const commentModel = {
  // 生成评论 ID
  generateId() {
    return 'm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  },

  create({ cardId, userId, userName, userAvatar, content }) {
    const commentId = this.generateId();
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      INSERT INTO card_comments (id, card_id, user_id, user_name, user_avatar, content, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(commentId, cardId, userId, userName, userAvatar, content, now);

    // 互动奖励：发表评论奖励 2 金币
    userModel.addCoins(userId, 2);

    return {
      id: commentId,
      userName,
      userAvatar,
      content,
      createTime: '刚刚',
    };
  },

  findByCardId(cardId, { page = 1, pageSize = 20 } = {}) {
    const offset = (page - 1) * pageSize;

    // 统计总数
    const countRow = db.prepare('SELECT COUNT(*) as total FROM card_comments WHERE card_id = ?').get(cardId);
    const total = countRow?.total || 0;

    // 倒序查询
    const stmt = db.prepare(`
      SELECT id, user_name, user_avatar, content, created_at
      FROM card_comments
      WHERE card_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `);
    const rows = stmt.all(cardId, pageSize, offset);

    const list = rows.map((r) => ({
      id: r.id,
      userName: r.user_name,
      userAvatar: r.user_avatar,
      content: r.content,
      createTime: formatRelativeTime(r.created_at),
    }));

    const hasMore = offset + rows.length < total;

    return { list, total, hasMore };
  },
};

module.exports = {
  db,
  userModel,
  cardModel,
  commentModel,
  formatRelativeTime,
};

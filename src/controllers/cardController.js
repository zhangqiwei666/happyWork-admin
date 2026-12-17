const { cardModel, commentModel, userModel } = require('../db');
const { checkContentSecurity } = require('../utils/wechat');

// 内存中记录用户发评论时间戳，实现 5 秒限频
const userLastCommentTime = new Map();

/**
 * 1. 创建/上传卡片 (POST /api/cards) - 需登录
 * 请求体: clientId, dateStr, weekDay, moodId, moodName, moodEmoji, moodColor, moodGradient,
 *         weatherId, weatherName, weatherEmoji, weatherTemp, quote, note, nickName, avatarUrl
 * 幂等设计: 同一用户重复提交同一个 clientId 时，返回已有卡片的 id
 */
async function createCard(req, res) {
  try {
    const {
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
      nickName,
      avatarUrl,
    } = req.body;

    if (!clientId) {
      return res.status(400).json({
        code: 400,
        msg: '缺少参数: clientId',
      });
    }

    if (!moodId || !moodName || !moodEmoji) {
      return res.status(400).json({
        code: 400,
        msg: '缺少必要的心情信息 (moodId, moodName, moodEmoji)',
      });
    }

    // 幂等性校验：如果当前用户已经同步过这个 clientId，直接返回已有卡片 id
    const existing = cardModel.findByClientAndUser(clientId, req.user.id);
    if (existing) {
      return res.status(200).json({
        code: 0,
        msg: '卡片已存在',
        data: {
          id: existing.id,
        },
      });
    }

    // 内容安全检测：note 字段内容审核
    if (note && note.trim()) {
      const secCheck = await checkContentSecurity(note, req.user.openid);
      if (!secCheck.pass) {
        return res.status(200).json({
          code: 4001,
          msg: secCheck.msg || '内容含违规信息，请修改后再试',
        });
      }
    }

    // 如果上传了展示昵称/头像，且用户原本没有头像或为默认昵称，可更新用户表
    if (nickName || avatarUrl) {
      userModel.updateProfile(req.user.id, {
        nickname: nickName,
        avatar_url: avatarUrl,
      });
    }

    // 创建卡片
    const newCard = cardModel.create({
      userId: req.user.id,
      clientId,
      dateStr: dateStr || new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      weekDay: weekDay || '星期三',
      moodId,
      moodName,
      moodEmoji,
      moodColor,
      moodGradient,
      weatherId,
      weatherName: weatherName || '晴朗明媚',
      weatherEmoji: weatherEmoji || '☀️',
      weatherTemp: weatherTemp || '25℃',
      quote: quote || '',
      note: note ? note.trim() : '',
    });

    // 给予用户 10 娱乐金币奖励
    userModel.addCoins(req.user.id, 10);

    return res.status(200).json({
      code: 0,
      msg: '卡片上传成功',
      data: {
        id: newCard.id,
      },
    });
  } catch (error) {
    console.error('[Card Error] 创建卡片失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '创建卡片失败: ' + error.message,
    });
  }
}

/**
 * 2. 获取卡片详情 (GET /api/cards/:id) - 登录可选
 * 重要：未登录用户绝对不要返回 401！
 * 返回包含 isOwner / reactions / myReactions / commentCount / creator
 */
async function getCardDetail(req, res) {
  try {
    const cardId = req.params.id;
    if (!cardId) {
      return res.status(400).json({ code: 400, msg: '缺少卡片 ID' });
    }

    const currentUserId = req.user ? req.user.id : null;
    const card = cardModel.getDetail(cardId, currentUserId);

    if (!card) {
      return res.status(404).json({
        code: 404,
        msg: '卡片不存在',
      });
    }

    return res.status(200).json({
      code: 0,
      msg: '',
      data: card,
    });
  } catch (error) {
    console.error('[Card Error] 获取卡片详情失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取卡片详情失败: ' + error.message,
    });
  }
}

/**
 * 3. 获取评论列表 (GET /api/cards/:id/comments?page=1&pageSize=20) - 登录可选
 * 重要：未登录用户不要返回 401
 */
async function getComments(req, res) {
  try {
    const cardId = req.params.id;
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 20;

    if (!cardId) {
      return res.status(400).json({ code: 400, msg: '缺少卡片 ID' });
    }

    const result = commentModel.findByCardId(cardId, { page, pageSize });

    return res.status(200).json({
      code: 0,
      msg: '',
      data: result,
    });
  } catch (error) {
    console.error('[Card Error] 获取评论列表失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取评论失败: ' + error.message,
    });
  }
}

/**
 * 4. 发表评论 (POST /api/cards/:id/comments) - 需登录
 * 请求体: { content, nickName, avatarUrl }
 * 内容 1~200 字，msgSecCheck 内容安全检测，5 秒限频
 */
async function addComment(req, res) {
  try {
    const cardId = req.params.id;
    const { content, nickName, avatarUrl } = req.body;

    if (!cardId) {
      return res.status(400).json({ code: 400, msg: '缺少卡片 ID' });
    }

    const card = cardModel.findById(cardId);
    if (!card) {
      return res.status(404).json({ code: 404, msg: '卡片不存在' });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ code: 400, msg: '评论内容不能为空' });
    }

    const trimmedContent = content.trim();
    if (trimmedContent.length > 200) {
      return res.status(400).json({ code: 400, msg: '留言最多 200 字' });
    }

    // 限频检测：同一用户 5 秒内最多发 1 条评论
    const now = Date.now();
    const lastTime = userLastCommentTime.get(req.user.id) || 0;
    if (now - lastTime < 5000) {
      return res.status(429).json({
        code: 429,
        msg: '评论太频繁啦，请稍候再试~',
      });
    }

    // 微信内容安全审核
    const secCheck = await checkContentSecurity(trimmedContent, req.user.openid);
    if (!secCheck.pass) {
      return res.status(200).json({
        code: 4001,
        msg: secCheck.msg || '内容含违规信息，请修改后再试',
      });
    }

    // 记录发评时间
    userLastCommentTime.set(req.user.id, now);

    const userName = nickName || req.user.nickname || '温暖好友';
    const userAvatar = avatarUrl || req.user.avatar_url || 'https://tdesign.gtimg.com/mobile/demos/avatar4.png';

    const comment = commentModel.create({
      cardId,
      userId: req.user.id,
      userName,
      userAvatar,
      content: trimmedContent,
    });

    return res.status(200).json({
      code: 0,
      msg: '评论发表成功',
      data: comment,
    });
  } catch (error) {
    console.error('[Card Error] 发表评论失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '发表评论失败: ' + error.message,
    });
  }
}

/**
 * 5. 轻互动切换 (POST /api/cards/:id/reactions) - 需登录
 * 请求体: { type: "hug" | "tea" | "pet" | "cheer" }
 * 再次提交同一 type 表示取消
 */
async function toggleReaction(req, res) {
  try {
    const cardId = req.params.id;
    const { type } = req.body;

    const validTypes = ['hug', 'tea', 'pet', 'cheer'];
    if (!type || !validTypes.includes(type)) {
      return res.status(400).json({
        code: 400,
        msg: '无效的互动类型 (仅支持 hug, tea, pet, cheer)',
      });
    }

    const card = cardModel.findById(cardId);
    if (!card) {
      return res.status(404).json({ code: 404, msg: '卡片不存在' });
    }

    const result = cardModel.toggleReaction(cardId, req.user.id, type);

    return res.status(200).json({
      code: 0,
      msg: '',
      data: result,
    });
  } catch (error) {
    console.error('[Card Error] 互动操作失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '互动操作失败: ' + error.message,
    });
  }
}

/**
 * 6. 获取今日卡片 (GET /api/cards/today/mine) - 需登录
 */
async function getTodayCard(req, res) {
  try {
    const card = cardModel.findTodayCard(req.user.id);
    return res.status(200).json({
      code: 0,
      msg: '',
      data: card,
    });
  } catch (error) {
    return res.status(500).json({
      code: 500,
      msg: '获取今日卡片失败: ' + error.message,
    });
  }
}

/**
 * 7. 广场发现卡片列表 (GET /api/cards/square) - 登录可选
 */
async function getSquareCards(req, res) {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 20;
    const moodId = req.query.moodId || null;
    const currentUserId = req.user ? req.user.id : null;

    const list = cardModel.findSquareList({
      page,
      pageSize,
      currentUserId,
      moodId,
    });

    return res.status(200).json({
      code: 0,
      msg: '',
      data: {
        list,
        page,
        pageSize,
      },
    });
  } catch (error) {
    return res.status(500).json({
      code: 500,
      msg: '获取广场列表失败: ' + error.message,
    });
  }
}

module.exports = {
  createCard,
  getCardDetail,
  getComments,
  addComment,
  toggleReaction,
  getTodayCard,
  getSquareCards,
};

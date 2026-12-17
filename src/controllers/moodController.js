const { cardModel, commentModel, userModel } = require('../db');

// moodId 映射字典（将 happy/tired 等映射为小程序前端使用的 moodId）
const MOOD_MAP = {
  happy: { moodId: 'energized', moodName: '元气满满', moodEmoji: '🌞', moodColor: '#FA8C16' },
  excited: { moodId: 'energized', moodName: '元气满满', moodEmoji: '🌞', moodColor: '#FA8C16' },
  peaceful: { moodId: 'zen', moodName: '佛系平和', moodEmoji: '🍵', moodColor: '#52C41A' },
  chill: { moodId: 'chill', moodName: '放空摸鱼', moodEmoji: '☁️', moodColor: '#13C2C2' },
  tired: { moodId: 'exhausted', moodName: '电量告急', moodEmoji: '💤', moodColor: '#722ED1' },
  sad: { moodId: 'emo', moodName: '略微Emo', moodEmoji: '🌧️', moodColor: '#597EF7' },
  angry: { moodId: 'furious', moodName: '暴躁拆家', moodEmoji: '🔥', moodColor: '#F5222D' },
};

// 1. 上传/记录心情并生成今日卡片
async function createCard(req, res) {
  try {
    const {
      mood_type,
      moodType,
      mood_score,
      moodScore = 5,
      content,
      bg_theme,
      bgTheme = 'default',
      images = [],
      clientId,
    } = req.body;

    const rawMood = mood_type || moodType;
    const finalScore = mood_score !== undefined ? mood_score : moodScore;
    const finalBgTheme = bg_theme || bgTheme;

    if (!rawMood) {
      return res.status(400).json({
        code: 400,
        msg: '请选择今日心情类型 (如: happy, excited, peaceful, tired, sad 等)',
        message: '请选择今日心情类型 (如: happy, excited, peaceful, tired, sad 等)',
      });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({
        code: 400,
        msg: '请输入您的心情感悟或想法',
        message: '请输入您的心情感悟或想法',
      });
    }

    const moodMeta = MOOD_MAP[rawMood] || {
      moodId: rawMood,
      moodName: rawMood,
      moodEmoji: '✨',
      moodColor: '#13C2C2',
    };

    const todayDate = new Date();
    const dateStr = `${todayDate.getFullYear()}.${String(todayDate.getMonth() + 1).padStart(2, '0')}.${String(
      todayDate.getDate()
    ).padStart(2, '0')}`;
    const weekDays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    const weekDay = weekDays[todayDate.getDay()];

    const card = cardModel.create({
      userId: req.user.id,
      clientId: clientId || 'mood_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      dateStr,
      weekDay,
      moodId: moodMeta.moodId,
      moodName: moodMeta.moodName,
      moodEmoji: moodMeta.moodEmoji,
      moodColor: moodMeta.moodColor,
      moodGradient: '',
      weatherId: 'sunny',
      weatherName: '晴朗明媚',
      weatherEmoji: '☀️',
      weatherTemp: '25℃',
      quote: '',
      note: content.trim(),
    });

    userModel.addCoins(req.user.id, 10);

    const fullCard = cardModel.getDetail(card.id, req.user.id);
    fullCard.like_count = fullCard.reactions ? fullCard.reactions.hug : 0;
    fullCard.bg_theme = finalBgTheme;
    fullCard.content = card.note;

    return res.status(200).json({
      code: 0,
      msg: '心情记录成功，已生成今日分享卡片！获得 10 娱乐金币 🎉',
      message: '心情记录成功，已生成今日分享卡片！获得 10 娱乐金币 🎉',
      data: {
        card: fullCard,
        rewardCoins: 10,
        author: {
          id: req.user.id,
          nickname: req.user.nickname,
          avatar_url: req.user.avatar_url,
        },
      },
    });
  } catch (error) {
    console.error('[Mood Error] 记录心情失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '记录心情失败: ' + error.message,
      message: '记录心情失败: ' + error.message,
    });
  }
}

// 2. 获取今日心情卡片（用于直接生成今日分享海报/卡片）
async function getTodayCard(req, res) {
  try {
    const card = cardModel.findTodayCard(req.user.id);
    if (!card) {
      return res.status(200).json({
        code: 0,
        msg: '今日尚未记录心情',
        message: '今日尚未记录心情',
        data: null,
      });
    }

    card.content = card.note;
    card.bg_theme = 'default';
    card.like_count = card.reactions ? card.reactions.hug : 0;

    return res.status(200).json({
      code: 0,
      msg: '获取今日卡片成功',
      message: '获取今日卡片成功',
      data: card,
    });
  } catch (error) {
    console.error('[Mood Error] 获取今日卡片失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取今日卡片失败: ' + error.message,
      message: '获取今日卡片失败: ' + error.message,
    });
  }
}

// 3. 获取我的心情记录列表
async function getMyCards(req, res) {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 10;

    const list = cardModel.findByUserId(req.user.id, { page, pageSize });

    return res.status(200).json({
      code: 0,
      msg: '获取我的心情列表成功',
      message: '获取我的心情列表成功',
      data: {
        list,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error('[Mood Error] 获取我的心情列表失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取列表失败: ' + error.message,
      message: '获取列表失败: ' + error.message,
    });
  }
}

// 4. 娱乐卡片广场（浏览他人分享的心情卡片）
async function getSquareCards(req, res) {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 10;
    const moodType = req.query.moodType || null;

    const list = cardModel.findSquareList({
      page,
      pageSize,
      currentUserId: req.user ? req.user.id : null,
      moodId: moodType,
    });

    return res.status(200).json({
      code: 0,
      msg: '获取广场列表成功',
      message: '获取广场列表成功',
      data: {
        list,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error('[Mood Error] 获取广场列表失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取广场列表失败: ' + error.message,
      message: '获取广场列表失败: ' + error.message,
    });
  }
}

// 5. 获取某张卡片详情
async function getCardDetail(req, res) {
  try {
    const cardId = req.params.id;
    if (!cardId) {
      return res.status(400).json({ code: 400, msg: '无效的卡片ID', message: '无效的卡片ID' });
    }

    const card = cardModel.getDetail(cardId, req.user ? req.user.id : null);
    if (!card) {
      return res.status(404).json({ code: 404, msg: '心情卡片不存在或已被删除', message: '心情卡片不存在或已被删除' });
    }

    card.content = card.note;
    card.like_count = card.reactions ? card.reactions.hug : 0;

    return res.status(200).json({
      code: 0,
      msg: '获取卡片详情成功',
      message: '获取卡片详情成功',
      data: card,
    });
  } catch (error) {
    console.error('[Mood Error] 获取卡片详情失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取详情失败: ' + error.message,
      message: '获取详情失败: ' + error.message,
    });
  }
}

// 6. 评论别人分享的心情记录卡片
async function createComment(req, res) {
  try {
    const { card_id, cardId, content } = req.body;
    const finalCardId = card_id || cardId;

    if (!finalCardId) {
      return res.status(400).json({
        code: 400,
        msg: '请指定要评论的心情卡片 ID',
        message: '请指定要评论的心情卡片 ID',
      });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({
        code: 400,
        msg: '评论内容不能为空',
        message: '评论内容不能为空',
      });
    }

    const targetCard = cardModel.findById(finalCardId);
    if (!targetCard) {
      return res.status(404).json({
        code: 404,
        msg: '被评论的心情卡片不存在或已被删除',
        message: '被评论的心情卡片不存在或已被删除',
      });
    }

    const comment = commentModel.create({
      cardId: finalCardId,
      userId: req.user.id,
      userName: req.user.nickname,
      userAvatar: req.user.avatar_url,
      content: content.trim(),
    });

    comment.user_name = comment.userName;
    comment.user_avatar = comment.userAvatar;

    return res.status(200).json({
      code: 0,
      msg: '评论成功！获得 2 娱乐金币 🪙',
      message: '评论成功！获得 2 娱乐金币 🪙',
      data: {
        comment,
        rewardCoins: 2,
      },
    });
  } catch (error) {
    console.error('[Comment Error] 发表评论失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '评论失败: ' + error.message,
      message: '评论失败: ' + error.message,
    });
  }
}

// 7. 获取某张卡片的评论列表
async function getComments(req, res) {
  try {
    const cardId = req.params.cardId || req.query.cardId;
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 20;

    if (!cardId) {
      return res.status(400).json({ code: 400, msg: '缺少卡片 ID', message: '缺少卡片 ID' });
    }

    const result = commentModel.findByCardId(cardId, { page, pageSize });

    const adaptedList = result.list.map((c) => ({
      ...c,
      user_name: c.userName,
      user_avatar: c.userAvatar,
    }));

    return res.status(200).json({
      code: 0,
      msg: '获取评论列表成功',
      message: '获取评论列表成功',
      data: {
        list: adaptedList,
        page,
        pageSize,
        total: result.total,
      },
    });
  } catch (error) {
    console.error('[Comment Error] 获取评论失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '获取评论列表失败: ' + error.message,
      message: '获取评论列表失败: ' + error.message,
    });
  }
}

// 8. 点赞 / 取消点赞卡片
async function toggleLike(req, res) {
  try {
    const { card_id, cardId } = req.body;
    const finalCardId = card_id || cardId;

    if (!finalCardId) {
      return res.status(400).json({ code: 400, msg: '请指定卡片 ID', message: '请指定卡片 ID' });
    }

    const targetCard = cardModel.findById(finalCardId);
    if (!targetCard) {
      return res.status(404).json({ code: 404, msg: '卡片不存在', message: '卡片不存在' });
    }

    const result = cardModel.toggleReaction(finalCardId, req.user.id, 'hug');
    const isLiked = result.myReactions.includes('hug');

    return res.status(200).json({
      code: 0,
      msg: isLiked ? '点赞成功' : '已取消点赞',
      message: isLiked ? '点赞成功' : '已取消点赞',
      data: {
        isLiked,
        likeCount: result.reactions.hug,
      },
    });
  } catch (error) {
    console.error('[Like Error] 操作点赞失败:', error);
    return res.status(500).json({
      code: 500,
      msg: '点赞操作失败: ' + error.message,
      message: '点赞操作失败: ' + error.message,
    });
  }
}

module.exports = {
  createCard,
  getTodayCard,
  getMyCards,
  getSquareCards,
  getCardDetail,
  createComment,
  getComments,
  toggleLike,
};

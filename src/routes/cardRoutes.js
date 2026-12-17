const express = require('express');
const router = express.Router();
const cardController = require('../controllers/cardController');
const { requireAuth, optionalAuth } = require('../middlewares/auth');

// 1. 创建/上传心情卡片（需登录）
router.post('/', requireAuth, cardController.createCard);

// 2. 广场发现卡片列表（登录可选）
router.get('/square', optionalAuth, cardController.getSquareCards);

// 3. 获取我今日的卡片（需登录）
router.get('/today/mine', requireAuth, cardController.getTodayCard);

// 4. 获取卡片详情（登录可选，未登录不可返回 401）
router.get('/:id', optionalAuth, cardController.getCardDetail);

// 5. 获取某张卡片的评论列表（登录可选，未登录不可返回 401）
router.get('/:id/comments', optionalAuth, cardController.getComments);

// 6. 发表评论（需登录）
router.post('/:id/comments', requireAuth, cardController.addComment);

// 7. 切换轻互动（抱抱/甜茶/摸头/干杯，需登录）
router.post('/:id/reactions', requireAuth, cardController.toggleReaction);

module.exports = router;

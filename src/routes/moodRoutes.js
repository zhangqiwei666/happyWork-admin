const express = require('express');
const router = express.Router();
const moodController = require('../controllers/moodController');
const { requireAuth } = require('../middlewares/auth');

// 全局强制鉴权：每次请求必须携带有效 Token
router.use(requireAuth);

// 1. 上传/记录心情卡片
router.post('/create', moodController.createCard);

// 2. 获取今日心情卡片（用于生成分享今日卡片海报）
router.get('/today', moodController.getTodayCard);

// 3. 获取我发布的心情记录列表
router.get('/my-list', moodController.getMyCards);

// 4. 娱乐卡片广场（发现并浏览大家分享的心情卡片）
router.get('/square', moodController.getSquareCards);

// 5. 获取某张卡片详情
router.get('/detail/:id', moodController.getCardDetail);

// 6. 评论别人分享的心情记录卡片
router.post('/comment', moodController.createComment);

// 7. 获取某张心情卡片的评论列表
router.get('/:cardId/comments', moodController.getComments);

// 8. 点赞 / 取消点赞卡片
router.post('/like', moodController.toggleLike);

module.exports = router;

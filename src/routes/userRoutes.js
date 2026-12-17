const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth } = require('../middlewares/auth');

// 获取个人资料（必须登录）
router.get('/profile', requireAuth, authController.getProfile);

// 更新个人资料（头像/昵称）
router.post('/update-profile', requireAuth, authController.updateProfile);

module.exports = router;

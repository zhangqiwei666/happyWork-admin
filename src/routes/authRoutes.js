const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth, optionalAuth } = require('../middlewares/auth');

// 微信小程序 code 登录
router.post('/wx-login', authController.wxLogin);

// 检查当前登录状态（静默检查，用于小程序冷启动）
router.get('/check', optionalAuth, authController.checkLoginStatus);

// 退出登录
router.post('/logout', requireAuth, authController.logout);

module.exports = router;

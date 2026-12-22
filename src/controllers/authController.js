const { code2Session, getPhoneNumber } = require('../utils/wechat');
const { generateToken, revokeToken } = require('../utils/jwt');
const { userModel } = require('../db');
const config = require('../config');

// 微信小程序一键登录接口（支持 loginCode / code，以及可选的 phoneCode）
async function wxLogin(req, res) {
  try {
    const { loginCode, code, phoneCode, userInfo = {}, mockOpenid = null } = req.body || {};
    const effectiveCode = loginCode || code;
    const validString = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 2048;
    if ((effectiveCode !== undefined && !validString(effectiveCode)) ||
        (phoneCode !== undefined && !validString(phoneCode)) ||
        (mockOpenid !== null && !validString(mockOpenid)) ||
        !userInfo || typeof userInfo !== 'object' || Array.isArray(userInfo) ||
        ['nickname', 'nickName', 'avatar_url', 'avatarUrl'].some((key) =>
          userInfo[key] !== undefined && typeof userInfo[key] !== 'string')) {
      return res.status(400).json({ code: 400, msg: '登录参数格式错误', message: '登录参数格式错误' });
    }

    let openid;
    let session_key;
    let unionid = null;

    // 开发环境如果提供 mockOpenid，支持模拟登录测试
    if (config.env === 'development' && config.wechat.allowMockLogin && mockOpenid) {
      openid = mockOpenid;
      session_key = 'mock_session_key_' + Date.now();
      console.log(`[Dev-Mock] 使用测试 openid 登录: ${openid}`);
    } else {
      if (!effectiveCode) {
        return res.status(400).json({
          code: 400,
          msg: '缺少参数: loginCode (请在小程序端调用 wx.login 获取)',
          message: '缺少参数: loginCode (请在小程序端调用 wx.login 获取)',
        });
      }

      // 请求微信服务端通过 code 换取 openid 和 session_key
      const sessionData = await code2Session(effectiveCode);
      openid = sessionData.openid;
      session_key = sessionData.session_key;
      unionid = sessionData.unionid;
    }

    // 如果前端传了 phoneCode，尝试换取手机号
    let phone = '';
    if (phoneCode) {
      phone = await getPhoneNumber(phoneCode) || '';
    }

    // 查询用户是否存在
    let user = userModel.findByOpenid(openid);
    let isNewUser = false;
    if (user && user.status !== 1) {
      return res.status(403).json({ code: 403, msg: '该账号已被禁用，请联系管理员', message: '该账号已被禁用，请联系管理员' });
    }

    if (!user) {
      // 新用户首次登录，自动注册
      isNewUser = true;
      user = userModel.create({
        openid,
        unionid,
        phone,
        session_key,
        nickname: userInfo.nickname || userInfo.nickName || '解压旅人',
        avatar_url: userInfo.avatar_url || userInfo.avatarUrl || 'https://tdesign.gtimg.com/mobile/demos/avatar1.png',
      });
      console.log(`[Auth] 新用户注册成功: ID=${user.id}, openid=${openid}`);
    } else {
      // 老用户更新登录状态
      user = userModel.updateLogin(user.id, session_key, phone || null);
      console.log(`[Auth] 用户登录成功: ID=${user.id}, openid=${openid}`);
    }

    // 生成 JWT Token
    const token = generateToken({
      userId: user.id,
      openid: user.openid,
    });

    // 格式化输出，完全对齐小程序端 auth.js / wxLoginApi 期望格式:
    // { token, openid, phone, nickName, avatarUrl }
    return res.status(200).json({
      code: 0,
      msg: '登录成功',
      message: '登录成功',
      data: {
        token,
        openid: user.openid,
        phone: user.phone || '',
        nickName: user.nickname,
        avatarUrl: user.avatar_url,
        isNewUser,
        userInfo: user,
      },
    });
  } catch (error) {
    console.error('[Auth Error] 微信登录失败:', error.message);
    return res.status(error.status || 500).json({
      code: error.code || 500,
      msg: error.message || '登录服务异常，请稍后重试',
      message: error.message || '登录服务异常，请稍后重试',
    });
  }
}

// 检查登录状态接口（轻量快速检查，用于小程序冷启动）
async function checkLoginStatus(req, res) {
  if (req.user) {
    return res.status(200).json({
      code: 0,
      msg: '用户已登录',
      data: {
        isLogin: true,
        userInfo: req.user,
      },
    });
  }

  // 没有 token 或 token 无效
  return res.status(200).json({
    code: 0,
    msg: '用户未登录',
    data: {
      isLogin: false,
      userInfo: null,
    },
  });
}

// 获取当前登录用户完整信息（需要强校验登录态）
async function getProfile(req, res) {
  return res.status(200).json({
    code: 0,
    msg: '获取成功',
    data: {
      ...req.user,
      nickName: req.user.nickname,
      avatarUrl: req.user.avatar_url,
    },
  });
}

// 更新用户资料（头像、昵称）
async function updateProfile(req, res) {
  try {
    const { nickname, avatar_url, avatarUrl, nickName, gender } = req.body;
    const finalNickname = nickname || nickName;
    const finalAvatarUrl = avatar_url || avatarUrl;

    const updatedUser = userModel.updateProfile(req.user.id, {
      nickname: finalNickname,
      avatar_url: finalAvatarUrl,
      gender,
    });

    return res.status(200).json({
      code: 0,
      msg: '个人信息更新成功',
      data: updatedUser,
    });
  } catch (error) {
    console.error('[User Error] 更新资料失败:', error.message);
    return res.status(500).json({
      code: 500,
      msg: '更新资料失败，请重试',
    });
  }
}

// 退出登录
function logout(req, res, next) {
  try {
    // 先持久化撤销记录，成功后才通知前端清除本地状态。
    revokeToken(req.auth.token, req.auth.expiresAt);
    return res.status(200).json({ code: 0, msg: '退出登录成功' });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  wxLogin,
  checkLoginStatus,
  getProfile,
  updateProfile,
  logout,
};

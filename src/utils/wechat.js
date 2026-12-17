const config = require('../config');

// 微信官方常见错误码字典
const WX_ERR_CODES = {
  [-1]: '系统繁忙，此时请开发者稍候再试',
  40029: 'js_code 无效（code 已失效或已被使用，每次 wx.login 生成的 code 仅能使用一次）',
  40163: 'code been used（code 已被使用，请重新在小程序端调用 wx.login 获取）',
  40013: 'AppID 无效，请核对小程序的 AppID 配置是否正确',
  40125: 'AppSecret 无效，请核对小程序的 AppSecret 配置是否正确',
  45011: 'API 调用太频繁，请稍候再试（高频访问限制）',
  87014: '内容含有违法违规内容',
};

// 内存中缓存 access_token
let cachedAccessToken = null;
let tokenExpiresAt = 0;

function wechatError(message, status = 502, code = status) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function fetchWechat(url, options = {}) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw wechatError('微信服务暂时不可用，请稍后重试');
    return await response.json();
  } catch (error) {
    if (error.status) throw error;
    throw wechatError('微信服务连接失败，请稍后重试');
  }
}

/**
 * 获取微信接口调用凭证 access_token（带内存缓存）
 */
async function getAccessToken() {
  const now = Date.now();
  if (cachedAccessToken && now < tokenExpiresAt) {
    return cachedAccessToken;
  }

  const { appId, appSecret } = config.wechat;
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(
    appId
  )}&secret=${encodeURIComponent(appSecret)}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      console.warn(`[WeChat] 获取 access_token HTTP 失败: ${res.status}`);
      return null;
    }
    const data = await res.json();
    if (data.access_token) {
      cachedAccessToken = data.access_token;
      // 提前 5 分钟过期
      tokenExpiresAt = now + (data.expires_in - 300) * 1000;
      return cachedAccessToken;
    } else {
      console.warn(`[WeChat] 获取 access_token 微信返回错误:`, data);
      return null;
    }
  } catch (err) {
    console.warn(`[WeChat] 请求 access_token 异常:`, err.message);
    return null;
  }
}

/**
 * 通过 wx.login 的 code 换取 openid 和 session_key
 * @param {string} code 微信小程序端 wx.login 拿到的临时凭证
 * @returns {Promise<{openid: string, session_key: string, unionid?: string}>}
 */
async function code2Session(code) {
  if (!code) {
    throw new Error('缺少微信登录凭证 code');
  }

  const { appId, appSecret, code2SessionUrl } = config.wechat;
  if (!appId || !appSecret) {
    throw wechatError('服务端尚未配置微信 AppID 或 AppSecret', 503);
  }
  const url = `${code2SessionUrl}?appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(
    appSecret
  )}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;

  const data = await fetchWechat(url);

  if (data.errcode && data.errcode !== 0) {
    const errorMsg = WX_ERR_CODES[data.errcode] || data.errmsg || '微信接口校验失败';
    const error = new Error(`[微信登录失败 ${data.errcode}] ${errorMsg}`);
    error.code = data.errcode;
    error.status = [40029, 40163].includes(data.errcode) ? 400 : 502;
    throw error;
  }

  if (typeof data.openid !== 'string' || !data.openid ||
      typeof data.session_key !== 'string' || !data.session_key) {
    throw wechatError('微信登录返回数据不完整，请重新登录');
  }

  return {
    openid: data.openid,
    session_key: data.session_key,
    unionid: data.unionid || null,
  };
}

/**
 * 微信小程序获取用户手机号接口 (getPhoneNumber)
 * @param {string} phoneCode 手机号动态令牌
 */
async function getPhoneNumber(phoneCode) {
  if (!phoneCode) return null;
  const token = await getAccessToken();
  if (!token) throw wechatError('暂时无法获取手机号，请稍后重试');

  try {
    const url = `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${token}`;
    const data = await fetchWechat(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: phoneCode }),
    });
    if (data.errcode === 0 && data.phone_info) {
      const phone = data.phone_info.phoneNumber || data.phone_info.purePhoneNumber;
      if (typeof phone === 'string' && phone) return phone;
    }
    throw wechatError('手机号授权已失效或获取失败，请重新授权', 400);
  } catch (err) {
    throw err;
  }
}

/**
 * 文本内容安全检测 (msgSecCheck v2)
 * @param {string} content 需要检测的文本
 * @param {string} openid 用户 openid
 * @returns {Promise<{pass: boolean, msg?: string}>}
 */
async function checkContentSecurity(content, openid = '') {
  if (!content || !content.trim()) return { pass: true };

  // 开发环境或未获取到 token 时做降级放行，避免阻断离线开发
  const token = await getAccessToken();
  if (!token) {
    return { pass: true };
  }

  try {
    const url = `https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${token}`;
    const payload = {
      content: content.trim(),
      version: 2,
      scene: 2, // 2: 评论/论坛
      openid: openid || undefined,
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.errcode === 87014 || (data.result && data.result.suggest === 'risky')) {
      return { pass: false, msg: '内容含违规信息，请修改后再试' };
    }
    return { pass: true };
  } catch (err) {
    console.warn('[WeChat] msgSecCheck 检查失败，放行:', err.message);
    return { pass: true };
  }
}

module.exports = {
  code2Session,
  getAccessToken,
  getPhoneNumber,
  checkContentSecurity,
  WX_ERR_CODES,
};

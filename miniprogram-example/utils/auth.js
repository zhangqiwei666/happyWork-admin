const { request } = require('./request');
let loginPromise;
let logoutPromise;
function syncSession(token, userInfo) {
  if (token) { wx.setStorageSync('token', token); wx.setStorageSync('userInfo', userInfo); }
  else { wx.removeStorageSync('token'); wx.removeStorageSync('userInfo'); }
  const status = { isLogin: !!token, userInfo: token ? userInfo : null };
  const app = getApp(); Object.assign(app.globalData, status);
  if (app.loginCheckReadyCallback) app.loginCheckReadyCallback(status);
  return status;
}
function wxLoginAction({ phoneCode } = {}) {
  if (loginPromise) return loginPromise;
  wx.showLoading({ title: '正在登录...', mask: true });
  loginPromise = (async () => {
    try {
      // 退出进行中时，等旧凭证撤销完成再登录。
      if (logoutPromise) await logoutPromise;
      const code = await new Promise((resolve, reject) => wx.login({ timeout: 10000,
        success: res => res.code ? resolve(res.code) : reject(new Error('获取登录凭证失败')),
        fail: () => reject(new Error('微信登录调用失败，请重试')),
      }));
      const res = await request({ url: '/api/auth/wx-login', method: 'POST', data: { code, ...(phoneCode ? { phoneCode } : {}) }, silent: true });
      if (res.code !== 0 || !res.data || !res.data.token || !res.data.userInfo) throw new Error(res.msg || res.message || '登录返回数据异常');
      syncSession(res.data.token, res.data.userInfo);
      wx.showToast({ title: '登录成功', icon: 'success' });
      return res.data;
    } catch (err) {
      wx.showToast({ title: err.msg || err.message || '登录失败，请重试', icon: 'none' }); throw err;
    } finally { wx.hideLoading(); loginPromise = null; }
  })();
  return loginPromise;
}
async function checkLoginStatus() {
  const token = wx.getStorageSync('token');
  if (!token) return syncSession(null, null);
  try {
    const res = await request({ url: '/api/auth/check', silent: true });
    if (wx.getStorageSync('token') !== token) return { isLogin: getApp().globalData.isLogin, userInfo: getApp().globalData.userInfo };
    return res.code === 0 && res.data && res.data.isLogin ? syncSession(token, res.data.userInfo) : syncSession(null, null);
  } catch (err) { return { isLogin: false, userInfo: null }; }
}
function logout() {
  if (logoutPromise) return logoutPromise;
  logoutPromise = (async () => {
    // 若登录已经开始，先等待它结束，再撤销它写入的凭证。
    if (loginPromise) {
      try { await loginPromise; } catch (err) { /* 登录失败时仍清理本地状态 */ }
    }
    const token = wx.getStorageSync('token');
    if (!token) return syncSession(null, null);
    try {
      await request({ url: '/api/auth/logout', method: 'POST', silent: true });
    } catch (err) {
      // 401 代表旧凭证已不可用，可安全完成本地退出。
      if (err.code !== 401) {
        wx.showToast({ title: '退出失败，请检查网络后重试', icon: 'none' });
        throw err;
      }
    }
    if (wx.getStorageSync('token') === token) return syncSession(null, null);
    return { isLogin: getApp().globalData.isLogin, userInfo: getApp().globalData.userInfo };
  })().finally(() => { logoutPromise = null; });
  return logoutPromise;
}
module.exports = { wxLoginAction, checkLoginStatus, logout };

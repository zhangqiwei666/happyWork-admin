// 开发者工具及真机联调使用的 HTTPS 服务地址。
const BASE_URL = 'https://aiballs.cn/miniapp';
let prompting = false;
// JSON 请求与上传共用失效处理；上传单独兼容后端现有业务码 200。
function handleResponse(res, token, silent, resolve, reject, successCodes = [0]) {
  const body = res.data || {};
  if (res.statusCode === 401 || body.code === 401) {
    if (wx.getStorageSync('token') === token) {
      wx.removeStorageSync('token'); wx.removeStorageSync('userInfo');
      const app = getApp(); const status = { isLogin: false, userInfo: null };
      Object.assign(app.globalData, status);
      if (app.loginCheckReadyCallback) app.loginCheckReadyCallback(status);
    }
    if (!silent) showLoginPrompt();
    return reject({ ...body, code: 401 });
  }
  if (res.statusCode >= 200 && res.statusCode < 300 && successCodes.includes(body.code)) return resolve(body);
  if (!silent) wx.showToast({ title: body.msg || body.message || '请求失败', icon: 'none' });
  reject({ ...body, statusCode: res.statusCode });
}
function request({ url, method = 'GET', data = {}, needAuth = false, silent = false }) {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync('token');
    if (needAuth && !token) {
      if (!silent) showLoginPrompt();
      return reject({ code: 401, message: '请先登录' });
    }
    wx.request({
      url: BASE_URL + url, method, data, timeout: 15000,
      header: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      success(res) {
        handleResponse(res, token, silent, resolve, reject);
      },
      fail(err) { if (!silent) wx.showToast({ title: '网络连接失败，请检查服务', icon: 'none' }); reject(err); },
    });
  });
}
function showLoginPrompt() {
  if (prompting) return;
  prompting = true;
  wx.showModal({ title: '温馨提示', content: '登录后即可使用完整功能，是否立即微信登录？', confirmText: '立即登录', cancelText: '暂不登录',
    success(res) {
      if (!res.confirm) return;
      const pages = getCurrentPages(); const page = pages[pages.length - 1];
      if (page && typeof page.handleOpenLogin === 'function') page.handleOpenLogin();
    }, complete() { prompting = false; },
  });
}
module.exports = { request, showLoginPrompt, BASE_URL, handleResponse };

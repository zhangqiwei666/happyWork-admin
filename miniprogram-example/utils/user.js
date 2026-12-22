const { request } = require('./request');

function cacheProfile(userInfo) {
  // 仅更新仍处于登录状态的用户缓存。
  const app = getApp();
  wx.setStorageSync('userInfo', userInfo);
  app.globalData.userInfo = userInfo;
  if (app.loginCheckReadyCallback) app.loginCheckReadyCallback({ isLogin: true, userInfo });
}

async function profileRequest(url, method, data) {
  const token = wx.getStorageSync('token');
  const res = await request({ url, method, data, needAuth: true });
  if (token && wx.getStorageSync('token') === token) cacheProfile(res.data);
  return res;
}
const getProfile = () => profileRequest('/api/user/profile', 'GET');
const updateProfile = (data) => profileRequest('/api/user/update-profile', 'POST', data);
module.exports = { getProfile, updateProfile };

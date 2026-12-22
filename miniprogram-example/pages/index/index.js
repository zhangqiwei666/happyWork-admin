const app = getApp();
const { wxLoginAction, logout } = require('../../utils/auth');
const { request } = require('../../utils/request');
Page({
  data: { isLogin: false, userInfo: null, loggingIn: false, loggingOut: false },
  onLoad() {
    app.loginCheckReadyCallback = status => this.setData(status);
    if (app.loginReady) app.loginReady.then(() => this.syncSession());
  },
  onShow() { this.syncSession(); },
  onUnload() { app.loginCheckReadyCallback = null; },
  syncSession() { this.setData({ isLogin: app.globalData.isLogin, userInfo: app.globalData.userInfo }); },
  handleOpenLogin() { return this.handleLogin(); },
  async handleLogin() {
    if (this.data.loggingIn) return;
    this.setData({ loggingIn: true });
    try { await wxLoginAction(); this.syncSession(); }
    catch (err) { console.warn('登录未完成'); }
    finally { this.setData({ loggingIn: false }); }
  },
  async handleLogout() {
    if (this.data.loggingOut) return;
    this.setData({ loggingOut: true });
    try {
      await logout();
      this.syncSession();
      wx.showToast({ title: '退出登录成功', icon: 'success' });
    } catch (err) { /* 退出失败保留登录态，工具层提示用户重试 */ }
    finally { this.setData({ loggingOut: false }); }
  },
  async handleGetCoins() {
    try {
      const res = await request({ url: '/api/user/profile', needAuth: true });
      wx.showModal({ title: '我的娱乐账户', content: '昵称: ' + res.data.nickname + '\n金币: ' + res.data.coins + ' 币', showCancel: false });
    } catch (err) { /* 请求层已提示错误或引导登录 */ }
  },
});

const { checkLoginStatus } = require('./utils/auth');
App({
  globalData: { isLogin: false, userInfo: null },
  onLaunch() { this.loginReady = checkLoginStatus().then(status => { Object.assign(this.globalData, status); return status; }); },
});

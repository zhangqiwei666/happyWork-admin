const { BASE_URL, showLoginPrompt, handleResponse } = require('./request');

// 后端返回 /uploads/... 相对路径，供 image 组件使用时补齐服务地址。
function toAbsoluteUrl(url) {
  return url && url.startsWith('/') ? BASE_URL + url : url;
}
function uploadImage(filePath) {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync('token');
    if (!token) {
      showLoginPrompt();
      return reject({ code: 401, message: '请先登录' });
    }
    wx.uploadFile({
      url: BASE_URL + '/api/upload/image', filePath, name: 'file', timeout: 30000,
      // Content-Type 及 multipart boundary 由微信自动生成。
      header: { Authorization: 'Bearer ' + token },
      success(res) {
        let body;
        try { body = JSON.parse(res.data); }
        catch (err) {
          wx.showToast({ title: '上传响应格式异常', icon: 'none' });
          return reject({ code: 502, message: '上传响应格式异常' });
        }
        handleResponse({ statusCode: res.statusCode, data: body }, token, false, (result) => {
          resolve({ ...result, data: { ...result.data, url: toAbsoluteUrl(result.data.url) } });
        }, reject, [0, 200]);
      },
      fail(err) {
        wx.showToast({ title: '图片上传失败，请检查网络', icon: 'none' });
        reject(err);
      },
    });
  });
}
module.exports = { uploadImage, toAbsoluteUrl };

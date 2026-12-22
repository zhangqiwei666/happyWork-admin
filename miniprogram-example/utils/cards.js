const { request } = require('./request');
const cardPath = (id) => '/api/cards/' + encodeURIComponent(id);

// 均返回完整响应 { code, msg, data }，页面读取 res.data。
const createCard = (data) => request({ url: '/api/cards', method: 'POST', data, needAuth: true });
const getCardDetail = (id) => request({ url: cardPath(id) });
const getCardComments = (id, page = 1, pageSize = 20) => request({
  url: cardPath(id) + '/comments', data: { page, pageSize },
});
const addComment = (id, data) => request({
  url: cardPath(id) + '/comments', method: 'POST', data, needAuth: true,
});
const toggleReaction = (id, type) => request({
  url: cardPath(id) + '/reactions', method: 'POST', data: { type }, needAuth: true,
});
const getTodayCard = () => request({ url: '/api/cards/today/mine', needAuth: true });
const getSquareCards = (page = 1, pageSize = 20, moodId) => request({
  url: '/api/cards/square', data: { page, pageSize, ...(moodId ? { moodId } : {}) },
});
module.exports = { createCard, getCardDetail, getCardComments, addComment, toggleReaction, getTodayCard, getSquareCards };

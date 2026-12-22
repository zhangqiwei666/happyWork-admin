const { request } = require('./request');

/**
 * 上传/发布今日心情卡片
 * @param {Object} params
 * @param {string} params.moodType 心情类型: happy, excited, peaceful, tired, sad 等
 * @param {number} params.moodScore 兼容字段，当前后端不保存
 * @param {string} params.content 心情文字内容
 * @param {string} params.bgTheme 仅创建响应回显，后端不持久保存
 * @param {Array<string>} params.images 兼容字段，当前后端不保存
 */
async function createMoodCard(params) {
  return request({
    url: '/api/mood/create',
    method: 'POST',
    data: params,
    needAuth: true,
  });
}

/**
 * 获取今日心情卡片（用于直接生成今日分享海报/卡片）
 */
async function getTodayMoodCard() {
  return request({
    url: '/api/mood/today',
    method: 'GET',
    needAuth: true,
  });
}

/**
 * 评论别人分享的心情记录卡片
 * @param {Object} params
 * @param {string} params.cardId 卡片 ID（c_...）
 * @param {string} params.content 评论内容
 * 当前后端不支持回复关系，replyToCommentId 不会保存。
 */
async function postComment(params) {
  return request({
    url: '/api/mood/comment',
    method: 'POST',
    data: params,
    needAuth: true,
  });
}

/**
 * 获取某张卡片的评论列表
 * @param {string} cardId 卡片 ID
 * @param {number} [page=1]
 * @param {number} [pageSize=20]
 */
async function getCardComments(cardId, page = 1, pageSize = 20) {
  return request({
    url: `/api/mood/${cardId}/comments?page=${page}&pageSize=${pageSize}`,
    method: 'GET',
    needAuth: true,
  });
}

/**
 * 点赞/取消点赞心情卡片
 * @param {string} cardId
 */
async function toggleCardLike(cardId) {
  return request({
    url: '/api/mood/like',
    method: 'POST',
    data: { cardId },
    needAuth: true,
  });
}

/**
 * 浏览娱乐卡片广场（发现大家的心情分享）
 */
async function getSquareCards(page = 1, pageSize = 10, moodType = null) {
  let url = `/api/mood/square?page=${page}&pageSize=${pageSize}`;
  if (moodType) url += `&moodType=${encodeURIComponent(moodType)}`;
  return request({
    url,
    method: 'GET',
    needAuth: true,
  });
}

module.exports = {
  getMyMoodCards: (page = 1, pageSize = 10) => request({ url: '/api/mood/my-list', data: { page, pageSize }, needAuth: true }),
  getMoodCardDetail: (id) => request({ url: '/api/mood/detail/' + encodeURIComponent(id), needAuth: true }),
  createMoodCard,
  getTodayMoodCard,
  postComment,
  getCardComments,
  toggleCardLike,
  getSquareCards,
};

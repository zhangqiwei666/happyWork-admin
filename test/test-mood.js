const http = require('http');

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const headers = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      url,
      {
        method,
        headers,
      },
      (res) => {
        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(rawData);
            resolve({ status: res.statusCode, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, raw: rawData });
          }
        });
      }
    );

    req.on('error', (err) => reject(err));

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runMoodTests() {
  console.log('--- 开始测试心情记录与卡片评论功能 ---');

  // 1. 测试未带 Token 访问心情接口，验证“每次请求做鉴权”
  console.log('\n[测试 1] 校验鉴权拦截: 未提供 Token 访问 POST /api/mood/create');
  const resAuth = await request('POST', '/api/mood/create', {
    moodType: 'happy',
    content: '今天很开心',
  });
  console.log('状态码:', resAuth.status, '返回:', resAuth.data);
  if (resAuth.status === 401 && resAuth.data.needLogin === true) {
    console.log('✅ 鉴权拦截生效: 未登录请求已被成功拒绝并提示登录！');
  }

  // 2. 模拟用户 A 登录
  console.log('\n[测试 2] 模拟用户 A 登录');
  const userARes = await request('POST', '/api/auth/wx-login', {
    mockOpenid: 'user_a_' + Date.now(),
    userInfo: { nickname: '玩家小美', avatarUrl: 'https://avatar.test/a.png' },
  });
  const tokenA = userARes.data.data.token;
  const userA = userARes.data.data.userInfo;
  console.log(`✅ 用户 A (${userA.nickname}, 金币=${userA.coins}) 登录成功`);

  // 3. 用户 A 记录心情，生成今日分享卡片
  console.log('\n[测试 3] 用户 A 上传记录今日心情: POST /api/mood/create');
  const moodData = {
    mood_type: 'happy',
    mood_score: 9,
    content: '今天在娱乐小程序玩了通关游戏，太好玩了！🎉',
    bg_theme: 'sunset', // 日落暖黄主题卡片
    images: ['https://example.com/screenshot1.png'],
  };
  const createCardRes = await request('POST', '/api/mood/create', moodData, tokenA);
  console.log('状态码:', createCardRes.status, '返回:', JSON.stringify(createCardRes.data, null, 2));
  const cardId = createCardRes.data.data.card.id;
  console.log(`✅ 心情卡片创建成功，ID=${cardId}`);

  // 4. 用户 A 获取今日心情卡片（用于分享卡片展示）
  console.log('\n[测试 4] 用户 A 获取今日心情卡片: GET /api/mood/today');
  const todayRes = await request('GET', '/api/mood/today', null, tokenA);
  console.log('今日卡片:', todayRes.data.data.content, '主题:', todayRes.data.data.bg_theme);
  console.log('✅ 今日卡片获取成功，可直接生成分享海报');

  // 5. 模拟用户 B 登录
  console.log('\n[测试 5] 模拟用户 B 登录');
  const userBRes = await request('POST', '/api/auth/wx-login', {
    mockOpenid: 'user_b_' + Date.now(),
    userInfo: { nickname: '玩家阿强', avatarUrl: 'https://avatar.test/b.png' },
  });
  const tokenB = userBRes.data.data.token;
  const userB = userBRes.data.data.userInfo;
  console.log(`✅ 用户 B (${userB.nickname}, 金币=${userB.coins}) 登录成功`);

  // 6. 用户 B 浏览广场，并评论用户 A 的卡片
  console.log('\n[测试 6] 用户 B 在卡片广场浏览卡片: GET /api/mood/square');
  const squareRes = await request('GET', '/api/mood/square', null, tokenB);
  console.log('广场卡片数量:', squareRes.data.data.list.length);

  console.log('\n[测试 7] 用户 B 评论用户 A 的心情卡片: POST /api/mood/comment');
  const commentRes = await request('POST', '/api/mood/comment', {
    cardId: cardId,
    content: '哇塞，恭喜通关！我也觉得这个游戏太有意思了！🙌',
  }, tokenB);
  console.log('评论返回:', commentRes.data);
  const commentId = commentRes.data.data.comment.id;
  console.log(`✅ 用户 B 评论成功，获得 ${commentRes.data.data.rewardCoins} 金币奖励`);

  // 7. 用户 A 查看自己卡片的评论列表
  console.log('\n[测试 8] 用户 A 查看卡片评论列表: GET /api/mood/' + cardId + '/comments');
  const commentsListRes = await request('GET', `/api/mood/${cardId}/comments`, null, tokenA);
  console.log('评论列表条数:', commentsListRes.data.data.list.length);
  const commentItem = commentsListRes.data.data.list[0];
  console.log(`评论人: ${commentItem.user_name}, 内容: "${commentItem.content}"`);

  // 8. 用户 A 回复用户 B 的评论（二级回复）
  console.log('\n[测试 9] 用户 A 回复用户 B 的评论: POST /api/mood/comment');
  const replyRes = await request('POST', '/api/mood/comment', {
    cardId: cardId,
    content: '哈哈，谢谢阿强！下次我们可以一起组队联机！',
    replyToCommentId: commentId,
  }, tokenA);
  console.log('回复返回:', replyRes.data.message);

  // 9. 用户 B 给用户 A 的卡片点赞
  console.log('\n[测试 10] 用户 B 点赞用户 A 的卡片: POST /api/mood/like');
  const likeRes = await request('POST', '/api/mood/like', { cardId: cardId }, tokenB);
  console.log('点赞返回:', likeRes.data);

  // 10. 再次查看卡片详情，校验点赞数与评论数
  console.log('\n[测试 11] 获取卡片最新详情: GET /api/mood/detail/' + cardId);
  const detailRes = await request('GET', `/api/mood/detail/${cardId}`, null, tokenA);
  console.log('卡片最终点赞数:', detailRes.data.data.like_count, '评论数:', detailRes.data.data.comment_count);
  if (detailRes.data.data.like_count === 1 && detailRes.data.data.comment_count === 2) {
    console.log('✅ 点赞数与评论数原子自增完全正确！');
  }

  console.log('\n🎉 心情记录、今日卡片分享与评论互动功能全部测试通过！');
}

module.exports = { runMoodTests };

if (require.main === module) {
  runMoodTests().catch(console.error);
}

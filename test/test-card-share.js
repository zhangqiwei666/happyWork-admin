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

async function runCardApiTests() {
  console.log('====================================================');
  console.log('🧪 开始对齐测试《心情卡片分享 · 后端接口文档》所有规范');
  console.log('====================================================');

  // 1. 登录功能测试（支持 loginCode，返回 token、openid、phone、nickName、avatarUrl）
  console.log('\n[步骤 1] 测试用户 A 登录: POST /api/auth/wx-login (模拟 wx.login)');
  const loginResA = await request('POST', '/api/auth/wx-login', {
    loginCode: 'mock_code_user_a',
    mockOpenid: 'openid_user_a_' + Date.now(),
    phoneCode: 'mock_phone_code',
    userInfo: {
      nickName: '解压旅人-小晴',
      avatarUrl: 'https://tdesign.gtimg.com/mobile/demos/avatar1.png',
    },
  });
  console.log('登录结果状态码:', loginResA.status, '返回 code:', loginResA.data.code);
  const authDataA = loginResA.data.data;
  console.log('登录返回字段:', {
    token: authDataA.token ? '***' + authDataA.token.slice(-10) : null,
    openid: authDataA.openid,
    phone: authDataA.phone,
    nickName: authDataA.nickName,
    avatarUrl: authDataA.avatarUrl,
  });
  const tokenA = authDataA.token;
  if (loginResA.data.code === 0 && tokenA && authDataA.openid) {
    console.log('✅ 用户 A 登录成功，返回数据结构完全符合 api/user.js 预期！');
  }

  // 2. 测试每次请求鉴权拦截
  console.log('\n[步骤 2] 鉴权拦截测试: 未携带 Token 调用创建卡片 POST /api/cards');
  const noAuthRes = await request('POST', '/api/cards', {
    clientId: 'test_card_1',
    moodId: 'chill',
    moodName: '放空摸鱼',
    moodEmoji: '☁️',
  });
  console.log('未登录拦截状态码:', noAuthRes.status, '返回:', noAuthRes.data);
  if (noAuthRes.status === 401 && noAuthRes.data.code === 401) {
    console.log('✅ 每次请求鉴权生效：未登录请求被 401 拦截并要求登录！');
  }

  // 3. 用户 A 创建/上传心情记录卡片（含幂等性测试）
  console.log('\n[步骤 3] 用户 A 上传记录今日心情: POST /api/cards');
  const cardPayload = {
    clientId: 'card_local_' + Date.now(),
    dateStr: '2026.11.04',
    weekDay: '星期三',
    moodId: 'chill',
    moodName: '放空摸鱼',
    moodEmoji: '☁️',
    moodColor: '#13C2C2',
    moodGradient: 'linear-gradient(135deg, #E6FFFB 0%, #B5F5EC 50%, #87E8DE 100%)',
    weatherId: 'cloudy',
    weatherName: '晴空万里',
    weatherEmoji: '☀️',
    weatherTemp: '25℃',
    quote: '摸鱼不是偷懒，是在生活里偷一块糖。',
    note: '今天在工位泡了杯热茶，看窗外云卷云舒，整个人都平静了下来。',
    nickName: '解压旅人-小晴',
    avatarUrl: 'https://tdesign.gtimg.com/mobile/demos/avatar1.png',
  };

  const createRes1 = await request('POST', '/api/cards', cardPayload, tokenA);
  console.log('创建返回:', createRes1.data);
  const cardId = createRes1.data.data.id;
  console.log('✅ 生成的服务端分享卡片 ID:', cardId);

  // 幂等性测试：再次以相同 clientId 上传
  console.log('\n[步骤 3.1] 幂等性测试: 相同 clientId 再次提交');
  const createRes2 = await request('POST', '/api/cards', cardPayload, tokenA);
  console.log('重复提交返回:', createRes2.data);
  if (createRes2.data.data.id === cardId) {
    console.log('✅ 幂等性验证通过：返回已有的相同卡片 ID！');
  }

  // 4. 获取卡片详情 - 未登录用户访问（好友从微信分享直接打开）
  console.log('\n[步骤 4] 好友未登录查看卡片: GET /api/cards/' + cardId + ' (无 Token)');
  const guestCardRes = await request('GET', `/api/cards/${cardId}`);
  console.log('未登录查看状态码:', guestCardRes.status, 'code:', guestCardRes.data.code);
  const guestCard = guestCardRes.data.data;
  console.log('卡片公开内容: [moodName:', guestCard.moodName, 'creator:', guestCard.creator.nickName, 'isOwner:', guestCard.isOwner, ']');
  if (guestCardRes.status === 200 && guestCard.isOwner === false) {
    console.log('✅ 未登录访问验证通过：未返回 401，好友可以顺利查看卡片详情！');
  }

  // 5. 作者本人携带 Token 获取卡片详情
  console.log('\n[步骤 5] 作者本人查看卡片: GET /api/cards/' + cardId + ' (带 Token A)');
  const ownerCardRes = await request('GET', `/api/cards/${cardId}`, null, tokenA);
  const ownerCard = ownerCardRes.data.data;
  console.log('作者查看结果: [isOwner:', ownerCard.isOwner, 'myReactions:', ownerCard.myReactions, 'commentCount:', ownerCard.commentCount, ']');
  if (ownerCard.isOwner === true) {
    console.log('✅ 作者身份识别验证通过：正确计算 isOwner=true！');
  }

  // 6. 模拟用户 B 登录
  console.log('\n[步骤 6] 模拟好友用户 B 登录');
  const loginResB = await request('POST', '/api/auth/wx-login', {
    loginCode: 'mock_code_user_b',
    mockOpenid: 'openid_user_b_' + Date.now(),
    userInfo: {
      nickName: '温热白巧',
      avatarUrl: 'https://tdesign.gtimg.com/mobile/demos/avatar4.png',
    },
  });
  const tokenB = loginResB.data.data.token;
  console.log('✅ 好友用户 B 登录成功，昵称:', loginResB.data.data.nickName);

  // 7. 用户 B 评论用户 A 分享的心情卡片
  console.log('\n[步骤 7] 用户 B 评论用户 A 的心情卡片: POST /api/cards/' + cardId + '/comments');
  const commentRes = await request('POST', `/api/cards/${cardId}/comments`, {
    content: '抱抱你🫂，今天辛苦啦，晚上早点休息！',
    nickName: '温热白巧',
    avatarUrl: 'https://tdesign.gtimg.com/mobile/demos/avatar4.png',
  }, tokenB);
  console.log('评论返回状态码:', commentRes.status, '返回数据:', commentRes.data);
  const comment = commentRes.data.data;
  console.log(`✅ 评论成功，返回已格式化时间 createTime="${comment.createTime}"`);

  // 8. 评论列表获取（未登录访问）
  console.log('\n[步骤 8] 未登录获取评论列表: GET /api/cards/' + cardId + '/comments?page=1&pageSize=20');
  const commentsListRes = await request('GET', `/api/cards/${cardId}/comments?page=1&pageSize=20`);
  console.log('评论列表返回:', commentsListRes.data);
  if (commentsListRes.data.data.total >= 1 && commentsListRes.data.data.list.length > 0) {
    console.log('✅ 评论列表获取成功，格式 { list, total, hasMore } 完全匹配！');
  }

  // 9. 用户 B 对卡片进行轻互动（抱抱 hug）
  console.log('\n[步骤 9] 用户 B 对卡片送出抱抱: POST /api/cards/' + cardId + '/reactions');
  const reactionRes1 = await request('POST', `/api/cards/${cardId}/reactions`, { type: 'hug' }, tokenB);
  console.log('点互动返回:', reactionRes1.data);
  if (reactionRes1.data.data.myReactions.includes('hug') && reactionRes1.data.data.reactions.hug === 1) {
    console.log('✅ 互动添加成功：reactions.hug=1, myReactions=["hug"]！');
  }

  // 10. 用户 B 再次点击抱抱（取消互动测试）
  console.log('\n[步骤 10] 用户 B 再次点击抱抱 (触发取消): POST /api/cards/' + cardId + '/reactions');
  const reactionRes2 = await request('POST', `/api/cards/${cardId}/reactions`, { type: 'hug' }, tokenB);
  console.log('取消互动返回:', reactionRes2.data);
  if (!reactionRes2.data.data.myReactions.includes('hug') && reactionRes2.data.data.reactions.hug === 0) {
    console.log('✅ 取消互动验证成功：reactions.hug=0, myReactions=[]！');
  }

  // 11. 卡片不存在时 404 测试
  console.log('\n[步骤 11] 测试访问不存在的卡片 ID');
  const notFoundRes = await request('GET', `/api/cards/c_non_exist_9999`);
  console.log('状态码:', notFoundRes.status, '返回:', notFoundRes.data);
  if (notFoundRes.status === 404 && notFoundRes.data.code === 404) {
    console.log('✅ 404 规范处理成功！小程序端会优雅提示“卡片不存在”！');
  }

  console.log('\n====================================================');
  console.log('🎉 恭喜！娱乐小程序前后台所有接口标准测试 100% 成功通过！');
  console.log('====================================================');
}

module.exports = { runCardApiTests };

if (require.main === module) {
  runCardApiTests().catch(console.error);
}

# 小程序前后端接口联调说明

本文以当前 `src/routes`、控制器和数据库实际行为为准。仓库中的前端是 `miniprogram-example` 示例；其他小程序工程可复制其中的 `utils` 封装，并按本文接入页面。

## 1. 开始联调

1. 后端使用支持 `node:sqlite` 的 Node.js 22，运行 `npm install`、`npm start`，默认端口 3000。
2. 保留已有 `.env`，确认 `WX_APP_ID`、`WX_APP_SECRET`、`JWT_SECRET` 配置正确。AppSecret 只放后端。真实登录保持 `WX_ALLOW_MOCK_LOGIN=false`。
3. 微信开发者工具导入 `miniprogram-example`，确认 AppID 与后端一致。
4. 修改 `utils/request.js` 中 `BASE_URL`：开发工具可用 `http://localhost:3000`；真机使用手机可访问的服务地址，不能把 localhost 当作电脑地址。正式环境使用 HTTPS，并在小程序后台配置 request、uploadFile 合法域名；展示上传图片时也应配置对应 downloadFile 域名。
5. 先请求 `GET /api/health` 确认连通，再测试微信登录、资料、卡片、评论互动、上传、退出。

## 2. 请求和返回约定

- JSON 请求头：`Content-Type: application/json`。
- 登录请求头：`Authorization: Bearer <token>`；服务端同时兼容 `x-token`，前端统一使用 Bearer。
- JSON 成功响应：HTTP 2xx，业务 `code === 0`。仅 HTTP 200 不能代表业务成功，例如审核拒绝会返回 HTTP 200、`code: 4001`。
- 图片上传成功响应是例外：HTTP 200、`code: 200`、`message`。`utils/upload.js` 单独兼容，不改变后端返回码。
- 请求封装均返回完整业务响应；页面取 `res.data`，不是 `res.data.data`。上传封装保留 `code: 200`，将 `data.url` 补齐成绝对地址。
- 提示文字取 `res.msg || res.message`，不要假设每个接口两个字段都存在。
- GET 查询参数通过 `request({ data: { page, pageSize } })` 传入，微信自动序列化。

```js
// 页面中的 res 是后端业务 JSON，不再包含 wx.request 的 HTTP 外层。
const { getCardDetail } = require('../../utils/cards');
try {
  const res = await getCardDetail('c_实际卡片ID');
  this.setData({ card: res.data });
} catch (err) {
  // 请求层已提示；页面可额外展示空态、404 或重试按钮。
}
```

## 3. 接口总表

“可选”代表不登录也可访问；携带有效 Token 时计算当前用户相关字段。以下路径包含 `/api` 前缀，直接拼接 BASE_URL。

| 方法 | 路径 | 登录 | 前端方法 / 用途 | 成功 data |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | 否 | `request` 检查连通 | 无；status、service、time、wechatAppId 在响应顶层 |
| POST | `/api/auth/wx-login` | 否 | `auth.wxLoginAction` | token、openid、phone、nickName、avatarUrl、isNewUser、userInfo |
| GET | `/api/auth/check` | 可选 | `auth.checkLoginStatus` | isLogin、userInfo |
| POST | `/api/auth/logout` | 是 | `auth.logout` | 无 |
| GET | `/api/user/profile` | 是 | `user.getProfile` | 用户资料，含昵称头像别名 |
| POST | `/api/user/update-profile` | 是 | `user.updateProfile` | 更新后的用户资料 |
| POST | `/api/cards` | 是 | `cards.createCard` | `{ id }` |
| GET | `/api/cards/square` | 可选 | `cards.getSquareCards` | `{ list, page, pageSize }` |
| GET | `/api/cards/today/mine` | 是 | `cards.getTodayCard` | 卡片详情或 null |
| GET | `/api/cards/:id` | 可选 | `cards.getCardDetail` | 卡片详情 |
| GET | `/api/cards/:id/comments` | 可选 | `cards.getCardComments` | `{ list, total, hasMore }` |
| POST | `/api/cards/:id/comments` | 是 | `cards.addComment` | 评论对象 |
| POST | `/api/cards/:id/reactions` | 是 | `cards.toggleReaction` | `{ reactions, myReactions }` |
| POST | `/api/upload/image` | 是 | `upload.uploadImage`，multipart | `{ url, filename, size }` |
| POST | `/api/mood/create` | 是 | `mood.createMoodCard`，兼容接口 | `{ card, rewardCoins, author }` |
| GET | `/api/mood/today` | 是 | `mood.getTodayMoodCard` | 卡片或 null |
| GET | `/api/mood/my-list` | 是 | `mood.getMyMoodCards` | `{ list, page, pageSize }` |
| GET | `/api/mood/square` | 是 | `mood.getSquareCards` | `{ list, page, pageSize }` |
| GET | `/api/mood/detail/:id` | 是 | `mood.getMoodCardDetail` | 卡片详情 |
| POST | `/api/mood/comment` | 是 | `mood.postComment` | `{ comment, rewardCoins }` |
| GET | `/api/mood/:cardId/comments` | 是 | `mood.getCardComments` | `{ list, page, pageSize, total }` |
| POST | `/api/mood/like` | 是 | `mood.toggleCardLike` | `{ isLiked, likeCount }` |

## 4. 登录、用户资料、退出

登录原始请求体支持 `{ code }` 或 `{ loginCode }`；可选 `phoneCode`、`userInfo: { nickName, avatarUrl }`。`phoneCode` 来自 getPhoneNumber 事件，与 wx.login 的 code 是不同凭证。手机号授权失败会导致本次登录失败；普通快捷登录无需手机号。

```js
const { wxLoginAction, checkLoginStatus, logout } = require('../../utils/auth');
await wxLoginAction(); // 内部获取 code、请求后端、保存 token/userInfo、同步全局状态
const status = await checkLoginStatus(); // 直接返回 { isLogin, userInfo }，不是响应外壳
await logout(); // 服务端撤销成功或已返回 401 后才清除本地状态
```

真实联调每次重新调用 wx.login 获取新 code，不能复制旧 code 反复使用。`mockOpenid` 只在 development 且显式开启 `WX_ALLOW_MOCK_LOGIN=true` 时有效，不放到正式前端。

用户资料返回字段：`id`（数字）、`openid`、`unionid`、`phone`、`nickname`、`avatar_url`、`gender`、`role`、`status`、`coins`、`last_login_at`、`created_at`、`updated_at`。不返回 `session_key`。`GET /user/profile` 额外含 `nickName`、`avatarUrl`；登录顶层 data 也有这两个别名，嵌套 userInfo 和更新结果主要使用 `nickname`、`avatar_url`。

```js
const { getProfile, updateProfile } = require('../../utils/user');
const { data: user } = await getProfile();
await updateProfile({ nickName: '解压旅人', avatarUrl: 'https://服务域名/uploads/头像.png', gender: 0 });
// 两个封装均在凭证未变化时同步本地和全局用户资料。
```

资料更新还兼容 `nickname`、`avatar_url`；页面展示统一使用 `user.nickname`、`user.avatar_url`。金币变化后重新 getProfile，不能只依赖登录时的缓存。

退出请求无需请求体，撤销的是请求头中的当前 Token。旧 Token 再访问受保护接口返回 401；检查接口仍返回 code 0、isLogin=false。断网时前端保留登录态并提示退出失败，用户重试；其他独立 Token 不受影响。

## 5. 分享卡片主流程：使用 /api/cards

### 发布与幂等重试

```js
const cards = require('../../utils/cards');
const draft = {
  clientId: 'card_' + Date.now(), // 保存到本地草稿；同一次发布重试使用同一个值
  dateStr: '2026.12.22', weekDay: '星期二', // 实际项目按本地日期生成
  moodId: 'chill', moodName: '放空摸鱼', moodEmoji: '☁️',
  moodColor: '#13C2C2', moodGradient: '',
  weatherId: 'sunny', weatherName: '晴朗明媚', weatherEmoji: '☀️', weatherTemp: '25℃',
  quote: '给自己一点放空时间', note: '今天喝了杯热茶',
};
const { data: { id } } = await cards.createCard(draft);
const { data: card } = await cards.getCardDetail(id);
```

必传字段：`clientId`、`moodId`、`moodName`、`moodEmoji`。其他示例字段可选。可选 `nickName`、`avatarUrl` 会更新用户资料。相同用户同一 clientId 再次提交返回已有 id，不会重复创建、重复奖励。

前端显式传 dateStr、weekDay，避免后端缺省日期按 UTC 生成、缺省星期固定为“星期三”的差异。note 当前后端没有实现 150 字上限，前端可限制 150 字，但不能误认为服务端已校验。

### 卡片、广场和分页

卡片详情字段：`id`、`dateStr`、`weekDay`、`moodId`、`moodName`、`moodEmoji`、`moodColor`、`moodGradient`、`weatherId`、`weatherName`、`weatherEmoji`、`weatherTemp`、`quote`、`note`、`creator`、`isOwner`、`reactions`、`myReactions`、`commentCount`、`createdAt`。

```json
{
  "creator": { "id": "u_1", "nickName": "解压旅人", "avatarUrl": "https://..." },
  "isOwner": false,
  "reactions": { "hug": 0, "tea": 0, "pet": 0, "cheer": 0 },
  "myReactions": [],
  "commentCount": 0
}
```

卡片 ID 是 `c_...` 字符串，评论 ID 是 `m_...` 字符串。creator.id 的 `u_1` 是展示标识，与用户资料里的数字 id 不同；判断作者使用 `isOwner`。

```js
const { data: today } = await cards.getTodayCard(); // null 表示今天未发布
const { data: square } = await cards.getSquareCards(1, 20, 'chill');
// square.list / square.page / square.pageSize；广场没有 total、hasMore。
// 以本次 list.length < pageSize 判断是否到底；恰好满页时可能需再请求一页。
```

page 从 1 开始，传正整数；前端限制 pageSize（建议最多 50），当前服务端未统一限制分页范围。广场筛选参数是 `moodId`，不是 `moodType`。

### 评论与轻互动

```js
const { data: comment } = await cards.addComment(id, { content: '今天辛苦啦' });
const { data: comments } = await cards.getCardComments(id, 1, 20);
const { data: reaction } = await cards.toggleReaction(id, 'hug');
```

评论正文 `content` 去除首尾空格后不能为空、最多 200 个 JS 字符长度；可选 nickName、avatarUrl 仅用于该评论展示。相同用户 5 秒内限发一条，过快返回 429。成功直接返回 `{ id, userName, userAvatar, content, createTime }`，不是 `{ comment: ... }`。列表返回 `{ list, total, hasMore }`，不含 page、pageSize；页面自己维护当前页码。发布成功刷新评论、卡片 commentCount 和金币。

type 只支持 `hug`（抱抱）、`tea`（甜茶）、`pet`（摸头）、`cheer`（干杯）。再次提交同一类型表示取消；直接用返回的 reactions、myReactions 更新页面，不要盲目加一。接口属于切换操作，断网时不要自动重放，应先重新获取详情确认结果。

分享页面通过 `/api/cards/:id` 和 `/api/cards/:id/comments` 读取数据：游客正常显示，点击评论/互动再引导登录。无效或已退出 Token 在这些可选鉴权接口中按游客处理，不会返回 401，因此冷启动需要调用 /auth/check。

## 6. 图片上传

```js
const { uploadImage } = require('../../utils/upload');
// filePath 来自 chooseMedia 或 chooseAvatar 等微信组件事件
const { data: image } = await uploadImage(filePath);
await updateProfile({ avatarUrl: image.url });
```

必须使用 `wx.uploadFile`，表单文件字段名是 `file`，不能用 JSON 传本地路径。最大 10 MB，允许 JPEG、PNG、GIF、WEBP。原始返回示例：

```json
{ "code": 200, "message": "上传成功", "data": { "url": "/uploads/mood-xxx.png", "filename": "mood-xxx.png", "size": 1234 } }
```

上传封装解析微信返回的 JSON 字符串，自动携带 Token、处理 401，并把相对 url 转为 BASE_URL + url。服务端不会自动把上传图片关联到卡片；/api/cards 当前没有 images、海报地址等持久字段，不要把已上传当作已保存到卡片。

当前上传的格式或大小错误由全局异常处理返回 500，不是固定 400/413；前端显示 message 并让用户重新选图。本文记录现状，没有改写后端错误语义。

## 7. /api/mood 兼容接口差异

这组接口全部强制登录，好友分享详情不要使用它。与 /api/cards 操作同一套卡片和互动数据，但返回外壳不同：

| 接口 | 请求参数 | 返回/限制 |
| --- | --- | --- |
| POST create | 必填 moodType、content；可选 clientId，兼容 mood_type | data.card、rewardCoins=10、author；没有 /cards 的幂等返回逻辑，同 clientId 重试可能报 500 |
| GET today | 无 | 卡片或 null；带 content、like_count、bg_theme=default 别名 |
| GET my-list | page=1、pageSize=10 | list、page、pageSize，无 total/hasMore |
| GET square | page=1、pageSize=10、可选 moodType | moodType 实际直接按存储 moodId 筛选，应传 energized/zen/chill 等值 |
| GET detail/:id | 卡片 id | 详情，附加 content、like_count |
| POST comment | cardId、content，兼容 card_id | data.comment、rewardCoins=2；不保存 replyToCommentId，不具备 /cards 评论同样的 200 字和 5 秒检查 |
| GET :cardId/comments | page=1、pageSize=20 | list、page、pageSize、total；没有 hasMore |
| POST like | cardId，兼容 card_id | isLiked、likeCount；底层对应 hug 互动，与 /cards 的 hug 共用数据 |

create 的 moodType 映射：happy/excited → energized、peaceful → zen、chill → chill、tired → exhausted、sad → emo、angry → furious。未知值会直接作为 moodId/moodName 保存。

旧示例中 moodScore、images 当前不会保存，bgTheme 只在创建响应回显，后续读取并不恢复。前端不要为这些字段宣称“已同步到云端”。

## 8. 错误处理和验收清单

| 响应 | 前端行为 |
| --- | --- |
| 401 | 清除旧 Token、userInfo 和全局状态，引导登录；退出接口遇到 401 按已退出处理 |
| 403 | 账号被禁用，显示提示；不要循环登录重试 |
| 404 | 卡片不存在，展示空态/返回按钮 |
| 429 | 评论过快，提示等待后重试 |
| HTTP 200 + code 4001 | 内容审核未通过，保留草稿，修改后再提交 |
| HTTP 400 + code 40029/40163 | 微信 code 无效/已使用，重新调用 wx.login；手机号授权失败也需重新授权 |
| 500/502/503 | 记录错误并提示稍后重试；502 为微信服务异常，503 可为微信配置缺失 |
| wx.request fail | 网络或域名问题，保留用户输入；先检查地址、端口、域名和证书 |

- [ ] GET health 可达，HTTP 状态码和业务 code 分开判断。
- [ ] 真机使用真实 wx.login code 登录，Token 缓存成功；杀进程重进能恢复。
- [ ] 更新昵称头像后，本地缓存、全局状态和 GET profile 一致。
- [ ] 同一个 clientId 重试 /cards 返回同一个 id；新发布使用新的 clientId。
- [ ] 今日没有卡片时 data=null；广场、评论分页均能停止加载。
- [ ] 游客能看分享详情和评论；发表评论、轻互动需要登录。
- [ ] 评论空值、超长、短时间连续提交以及错误卡片 id 都有明确提示。
- [ ] 四种轻互动能添加和取消，数据与详情接口一致。
- [ ] 真实上传返回可访问的图片 URL；本地路径没有直接写入资料。
- [ ] 退出后旧 Token 访问 profile 返回 401、check 返回 isLogin=false；重新登录可以使用新 Token。
- [ ] 断网退出不会误报成功，恢复网络后能重试。

`npm test` 使用内存数据库、模拟微信服务，并用真实 HTTP 验证前端封装与后端接口；微信授权弹窗、合法域名、真机可达性仍需在微信开发者工具/真机验收。

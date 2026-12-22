# 娱乐小程序后台服务 (Entertainment Mini-Program Backend)

前端对接请查看 [小程序接口联调说明](docs/frontend-integration.md)，包含全部接口、字段差异、前端封装用法与验收清单。

## 退出登录

小程序调用 `POST /api/auth/logout`，请求头携带 `Authorization: Bearer <token>`，无需请求体。成功响应为 HTTP 200、`{ "code": 0, "msg": "退出登录成功" }`。

后端把当前 Token 的 SHA-256 摘要和到期时间写入 SQLite 的 `revoked_tokens` 表，后续鉴权会拒绝这个 Token。数据库自动建表，撤销记录在服务重启后仍有效，过期记录按需清理。每次登录签发唯一的 `jti`，退出当前凭证不影响其他独立登录的凭证。

前端等待服务端撤销成功后清除缓存、全局用户信息和页面状态；重复退出或凭证已经无效时返回 401，前端按已退出处理。网络或服务异常时保留凭证并提示重试，避免误报成功。退出按钮在请求期间禁用。

SQLite 文件必须持久保存；多个独立服务实例应共享撤销存储。退出不会中断已经通过鉴权并正在执行的请求。

专为娱乐/解压小程序定制的高性能、轻量化 Node.js 后台服务。
已完整对接微信小程序原生端，并完美实现：**微信一键登录鉴权**、**每次请求强制/可选鉴权**、**记录今日心情并生成/上传分享卡片**、**评论别人分享的心情卡片及轻互动**。

---

## 🛠️ 技术选型与特性

1. **运行环境**：Node.js v22 (利用原生 `node:sqlite` 高性能本地嵌入式数据库，零复杂配置)
2. **Web 框架**：Express 4.x + CORS
3. **微信官方对接**：
   - AppID: `wx9ac09b5759f2f287`
   - AppSecret：仅通过服务端环境变量 WX_APP_SECRET 配置
   - `code2Session`：通过小程序端 `wx.login` 临时凭证快速换取 `openid` 与 `session_key`
   - `getPhoneNumber`：解析手机号快速验证组件令牌
   - `msgSecCheck` (v2)：评论与卡片用户文本安全审核
4. **安全鉴权**：
   - 采用 **JWT (JSON Web Token)**，支持 Bearer Token；SQLite 保存退出凭证的摘要，实现立即撤销
   - 严格鉴权：未登录或 Token 失效统一返回 `code: 401`，小程序端自动弹出登录弹窗
   - 可选鉴权：好友通过分享查看卡片详情与评论列表时允许未登录访问（不返回 401），登录后自动计算 `isOwner` 和 `myReactions`
5. **接口规范**：
   - 完全对齐小程序前台代码及 `docs/card-share-api.md` 标准返回格式：`{ code: 0, data: ..., msg: "" }`

---

## 📁 目录结构

```text
娱乐小程序后台/
├── data/                    # SQLite 数据库持久化目录 (app.db)
├── public/uploads/          # 用户上传的图片和卡片配图静态托管
├── src/
│   ├── config/              # 全局配置 (AppID, AppSecret, JWT, 端口等)
│   ├── controllers/         # 控制器层
│   │   ├── authController.js# 登录/个人资料控制器
│   │   ├── cardController.js# 心情卡片/评论/轻互动控制器
│   │   └── moodController.js# 兼容原广场与心情控制器
│   ├── db/                  # 数据库表结构定义与 DAO 模型 (users, cards, card_comments, card_reactions)
│   ├── middlewares/         # 鉴权中间件 (requireAuth, optionalAuth)
│   ├── routes/              # 路由层 (/api/auth, /api/user, /api/cards, /api/mood, /api/upload)
│   ├── utils/               # 工具类 (JWT 签发校验、微信 code2Session、内容安全审核)
│   └── index.js             # 服务主入口
├── test/                    # 完整自动化测试套件
│   ├── test-api.js          # 登录鉴权测试
│   ├── test-mood.js         # 心情互动测试
│   ├── test-card-share.js   # 严格对齐卡片分享接口文档测试
│   └── run-all.js           # 一键全套测试驱动脚本
├── .env                     # 环境变量配置文件
├── package.json             # 依赖与脚本
└── README.md
```

---

## 🚀 快速启动

### 1. 安装依赖
```bash
npm install
```

### 2. 启动服务
```bash
# 生产模式启动 (监听 3000 端口)
npm start

# 开发模式 (热更新)
npm run dev
```

### 3. 运行自动化测试
```bash
npm test
```

---

## 📡 核心接口规范速览

### 1. 微信登录与鉴权

- **微信登录**：`POST /api/auth/wx-login`
  - 入参：`{ "loginCode": "xxxx" }` 或 `{ "code": "xxxx", "phoneCode": "xxxx" }`
  - 返回：`{ "code": 0, "data": { "token": "...", "openid": "...", "nickName": "...", "avatarUrl": "..." }, "msg": "登录成功" }`
- **鉴权说明**：
  - 小程序启动时检查本地 token，未登录时显示微信快捷登录按钮；
  - 后续请求携带请求头：`Authorization: Bearer <token>`
  - 若 Token 失效，接口返回 `code: 401`，小程序拦截器会自动清除本地登录态并引导重新登录。

### 2. 心情卡片相关 (`/api/cards`)

- **上传/记录今日心情卡片**：`POST /api/cards`（**需登录**）
  - 入参：
    ```json
    {
      "clientId": "card_1730688000000",
      "dateStr": "2026.11.04",
      "weekDay": "星期三",
      "moodId": "chill",
      "moodName": "放空摸鱼",
      "moodEmoji": "☁️",
      "moodColor": "#13C2C2",
      "moodGradient": "linear-gradient(...)",
      "weatherName": "晴空万里",
      "weatherEmoji": "☀️",
      "weatherTemp": "25℃",
      "quote": "摸鱼不是偷懒，是在生活里偷一块糖。",
      "note": "今天在工位泡了杯热茶...",
      "nickName": "解压旅人",
      "avatarUrl": "https://..."
    }
    ```
  - 特性：`clientId` 幂等防重；随机生成不可猜测的卡片 ID 如 `c_8f75895e`。
  - 返回：`{ "code": 0, "data": { "id": "c_8f75895e" }, "msg": "卡片上传成功" }`

- **获取卡片详情**：`GET /api/cards/:id`（**登录可选**）
  - 未登录时正常返回详情，`isOwner=false`；登录后自动返回 `isOwner`、`myReactions`。
  - 返回：
    ```json
    {
      "code": 0,
      "data": {
        "id": "c_8f75895e",
        "dateStr": "2026.11.04",
        "weekDay": "星期三",
        "moodId": "chill",
        "moodName": "放空摸鱼",
        "moodEmoji": "☁️",
        "creator": { "id": "u_1", "nickName": "解压旅人", "avatarUrl": "https://..." },
        "isOwner": true,
        "reactions": { "hug": 8, "tea": 5, "pet": 6, "cheer": 4 },
        "myReactions": ["hug"],
        "commentCount": 12
      }
    }
    ```

### 3. 评论别人分享的卡片

- **发表评论**：`POST /api/cards/:id/comments`（**需登录**）
  - 入参：`{ "content": "抱抱你🫂，今天辛苦啦！", "nickName": "温热白巧", "avatarUrl": "..." }`
  - 特性：5 秒内限频、文本内容安全检测、自动奖励娱乐金币。
  - 返回：`{ "code": 0, "data": { "id": "m_xxx", "userName": "...", "content": "...", "createTime": "刚刚" } }`

- **获取评论列表**：`GET /api/cards/:id/comments?page=1&pageSize=20`（**登录可选**）
  - 返回：`{ "code": 0, "data": { "list": [...], "total": 1, "hasMore": false } }`

### 4. 轻互动（抱抱 / 甜茶 / 摸头 / 干杯）

- **轻互动切换**：`POST /api/cards/:id/reactions`（**需登录**）
  - 入参：`{ "type": "hug" }`（支持 `hug` | `tea` | `pet` | `cheer`，再次点击取消）
  - 返回：`{ "code": 0, "data": { "reactions": { "hug": 9, ... }, "myReactions": ["hug"] } }`

## 微信快捷登录接入

1. 复制 .env.example 为 .env（已有配置无需覆盖），填写 WX_APP_SECRET 和随机 JWT_SECRET。真实登录保持 WX_ALLOW_MOCK_LOGIN=false。
2. 运行 npm start。微信开发者工具导入 miniprogram-example 目录，使用对应 AppID。
3. 修改 miniprogram-example/utils/request.js 的 BASE_URL。开发工具本地调试可关闭合法域名校验；真机填写可访问的局域网 IP，正式环境使用已配置 request 合法域名的 HTTPS 地址。
4. 点击“微信一键快捷登录”：wx.login 获取 code，POST /api/auth/wx-login，成功码为 0；JWT 缓存后随请求发送。启动时 GET /api/auth/check 恢复登录态，401 清除本地和全局状态。退出时先调用 POST /api/auth/logout 撤销当前 JWT，再清除本地和全局状态。
5. 手机号是可选项：将 getPhoneNumber 事件中 detail.code 作为 wxLoginAction({ phoneCode }) 参数传入；用户拒绝授权时不要提交手机号凭证。它与 wx.login 的 code 不同。手机号获取失败会返回错误，请重新授权重试。普通快捷登录无需手机号授权，昵称头像默认使用应用资料。

运行 npm test 验证登录与现有心情卡片接口；测试使用内存数据库与模拟微信响应，不访问真实微信服务。真实微信登录还需在微信开发者工具或真机使用有效 code 联调。

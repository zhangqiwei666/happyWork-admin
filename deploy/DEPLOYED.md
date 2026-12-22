# 当前服务器部署记录

- 服务器：115.191.43.57，CentOS Stream 9。
- API 基础地址：https://aiballs.cn/miniapp
- 健康检查：https://aiballs.cn/miniapp/api/health
- 安装目录：/opt/entertainment-miniapp
- 运行方式：systemd，专用 miniapp 用户，复用现有 Node v22.15.0 可执行文件的独立副本。Docker 未启动，本次未使用 Docker。
- 服务仅监听 127.0.0.1:3100，Nginx HTTPS /miniapp/ 路径转发到服务根路径。原网站 /api 与 /app 保持原路由。
- 环境文件：/opt/entertainment-miniapp/.env，使用 production，模拟登录关闭。
- 数据库：/opt/entertainment-miniapp/data/app.db；图片：/opt/entertainment-miniapp/public/uploads。首次部署使用新数据库，未迁移本地业务数据库。
- Nginx 配置备份：/etc/nginx/nginx.conf.miniapp-backup-20261222150640。
- TLS 证书当前有效至 2027-02-07；需在到期前续期。

## 运维

```sh
systemctl status entertainment-miniapp
journalctl -u entertainment-miniapp -n 100 --no-pager
systemctl restart entertainment-miniapp
curl --fail https://aiballs.cn/miniapp/api/health
```

服务已开机自启。停止本项目可使用 systemctl stop entertainment-miniapp。备份业务数据时同时保留 SQLite 一致性备份、图片目录和服务端环境配置；不要用旧部署包覆盖 data 或 .env。

## 小程序

前端 utils/request.js 的 BASE_URL 已设为 https://aiballs.cn/miniapp。开发工具 project.config.json 已配置 urlCheck=false，方便开发工具联调；本次未操作微信公众平台合法域名列表。真机预览、体验版和发布前请将 https://aiballs.cn 加入 request、uploadFile 和相关 downloadFile 合法域名（只填写域名，不带 /miniapp 路径）。

示例工程使用 wx9ac09b5759f2f287；需以此小程序身份调用 wx.login。前端其他独立工程请同步 BASE_URL。

## 已验证

从本机外网访问 HTTPS health、check、游客广场成功；服务器微信官方凭证验证成功；验证 HTTPS 受保护接口、上传及公网图片访问、退出后 Token 失效、生产环境禁止 mockOpenid，并重启服务验证数据、图片与 Token 撤销记录保留。临时验收数据已清理。

真实 wx.login 登录和手机号授权仍需使用微信开发者工具/真机生成的动态 code 完成最终联调，不能以凭证验证代替。

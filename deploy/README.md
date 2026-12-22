# 火山服务器部署准备

实际已部署的服务器、HTTPS 地址和运维方式见 [DEPLOYED.md](DEPLOYED.md)。当前线上使用 systemd，以下 Docker 方案仅供后续迁移参考。

这些文件用于部署，不能作为已经部署成功的证明。部署包不包含真实密钥、数据库或用户上传文件。实际部署需要服务器连接信息。

## 已有 Docker Compose 的服务器

将部署包传到服务器独立目录并解压，参照 deploy/production.env.example 创建 .env，填写真实配置并限制文件读取权限。在应用目录执行：

```sh
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 api
curl --fail http://127.0.0.1:3000/api/health
```

SQLite 和上传图片使用两个持久卷；更新容器不清空数据。不要执行 docker compose down -v，该参数会删除持久数据。首次部署默认空数据库，本地 app.db 不在包内；已有业务数据迁移需另行一致性备份和恢复。

尚未安装 Docker 的服务器需根据系统选择安装方式；此说明不自动安装、不修改已有服务。先检查端口冲突，再按需设置 PORT。安全组和防火墙需允许前端使用的端口。

## 小程序访问

开发调试可将 miniprogram-example/utils/request.js 的 BASE_URL 改为 http://服务器公网IP:3000，开发者工具需要启用开发调试的“不校验合法域名”等选项。普通真机预览受微信域名校验和调试方式限制，必须实际验收。

正常预览、体验版和正式版应使用配置为合法域名的 HTTPS API 地址，需要域名解析和有效证书；配置 request、uploadFile 域名和图片相关域名。中国大陆服务器的域名访问要求应按实际域名状态确认。前端不存放 AppSecret。

## 验收

1. 容器健康，从服务器外请求 /api/health 成功。
2. 小程序实际 wx.login 换码、用户资料读取、图片上传和公网图片访问成功。
3. 退出后旧 Token 返回 401。
4. 重启后数据、图片及撤销状态仍保留。

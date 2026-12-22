// Prints only credential validity/error metadata, never the access token or secret.
const config = require('../src/config');
async function main() {
  const url = new URL('https://api.weixin.qq.com/cgi-bin/token');
  url.search = new URLSearchParams({
    grant_type: 'client_credential',
    appid: config.wechat.appId,
    secret: config.wechat.appSecret,
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  console.log(JSON.stringify({
    wechatCredentialsAccepted: !!data.access_token,
    errcode: data.errcode || 0,
    errmsg: data.errmsg || '',
  }));
  if (!data.access_token) process.exitCode = 1;
}
main().catch(() => { console.error('WeChat connection check failed'); process.exitCode = 1; });

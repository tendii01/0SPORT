#!/usr/bin/env node
/**
 * RunSense AI — Google Drive 3TB 賽事照片儲存一次性授權精靈
 *
 * 使用方式：
 *   GOOGLE_CLIENT_ID="你的ClientID" GOOGLE_CLIENT_SECRET="你的ClientSecret" node scripts/gdrive-auth-setup.mjs
 *
 * 執行前請確認 Google Cloud Console：
 * 1. 已啟用「Google Drive API」
 * 2. OAuth 同意畫面已發佈為「正式版 (In Production)」（避免 Refresh Token 7 天過期）
 * 3. 在 OAuth 2.0 用戶端的「已授權的重新導向 URI」暫時加入：http://localhost:4123/callback
 *    （授權完成拿到 Refresh Token 後即可移除此 localhost URI）
 */

import http from 'node:http';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const PORT = 4123;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
const FOLDER_NAME = 'RunSense-Race-Photos';

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    const clientId =
      process.env.GOOGLE_CLIENT_ID?.trim() ||
      (await rl.question('請貼上您的 GOOGLE_CLIENT_ID: ')).trim();
    const clientSecret =
      process.env.GOOGLE_CLIENT_SECRET?.trim() ||
      (await rl.question('請貼上您的 GOOGLE_CLIENT_SECRET: ')).trim();

    if (!clientId || !clientSecret) {
      console.error('❌ 缺少 GOOGLE_CLIENT_ID 或 GOOGLE_CLIENT_SECRET，已取消。');
      process.exit(1);
    }

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file');
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');

    console.log('\n============================================================');
    console.log('請在瀏覽器開啟下方網址，並使用您擁有 3TB 空間的 Google 帳號授權：');
    console.log('（若出現「未驗證應用程式」，請點「進階」→「前往...」）\n');
    console.log(authUrl.toString());
    console.log('\n============================================================');
    console.log(`正在等待授權回傳（監聽 ${REDIRECT_URI}）...\n`);

    const code = await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url || '/', `http://localhost:${PORT}`);
        if (url.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const err = url.searchParams.get('error');
        const authCode = url.searchParams.get('code');
        if (err || !authCode) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<h2>授權未完成</h2><p>${err || 'missing code'}</p>`);
          server.close();
          reject(new Error(err || '授權未回傳 code'));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<h2>✅ 授權成功！</h2><p>請回到終端機查看您的 GOOGLE_DRIVE_REFRESH_TOKEN 與資料夾 ID，此視窗可關閉。</p>'
        );
        server.close();
        resolve(authCode);
      });
      server.listen(PORT, '127.0.0.1');
      server.on('error', reject);
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(`交換憑證失敗：${JSON.stringify(tokenData)}`);
    }

    if (!tokenData.refresh_token) {
      throw new Error(
        'Google 未回傳 refresh_token，請到 Google 帳號安全設定移除舊授權後重試一次。'
      );
    }

    // 自動在您的 3TB Google Drive 建立專屬資料夾 RunSense-Race-Photos
    const folderRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      }
    );

    const folderData = await folderRes.json();
    if (!folderRes.ok || !folderData.id) {
      throw new Error(
        `建立資料夾失敗（請確認已在 Google Cloud Console 啟用 Google Drive API）：${JSON.stringify(folderData)}`
      );
    }

    console.log('\n🎉 設定完成！請將以下兩組環境變數貼到 Vercel 專案設定並重新部署：\n');
    console.log(`GOOGLE_DRIVE_REFRESH_TOKEN=${tokenData.refresh_token}`);
    console.log(`GOOGLE_DRIVE_FOLDER_ID=${folderData.id}`);
    console.log(
      `\n📁 已在您的 Google Drive 建立專屬私密資料夾：「${folderData.name}」`
    );
    console.log(
      '🔒 提醒：GOOGLE_DRIVE_REFRESH_TOKEN 請設為 Sensitive；完成後可從 Google Cloud Console 移除 http://localhost:4123/callback。\n'
    );
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('\n❌ 發生錯誤：', err.message || err);
  process.exit(1);
});

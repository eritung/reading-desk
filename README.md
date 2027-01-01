# 讀書桌

自己用的讀書紀錄 app：掃書背條碼、記短句和佳句、寫長心得。跑在 Cloudflare Workers，資料存在 D1。

## 第一次部署

1. 程式放在 GitHub repo（公開也可以，裡面沒有任何心得、密碼或金鑰）。
2. Cloudflare 後台 → Workers & Pages → Create → Import a repository，選這個 repo。指令用預設值（`npx wrangler deploy`）。第一次部署會自動建立資料庫。
3. 打開這個 Worker 的 Settings → Variables and Secrets，新增（類型選 **Secret**）：
   - `APP_PASSWORD`：登入密碼，至少 8 個字。沒設定之前，app 不會給任何人看資料。
   - `GOOGLE_BOOKS_API_KEY`：選填，有設才會查 Google Books。
4. 用手機打開 Worker 的網址，輸入密碼。iPhone 用 Safari 的分享 →「加入主畫面」。
5. 右上角 Aa → 匯入備份或 Notion 紀錄，選 `reading-import.json`。

換掉 `APP_PASSWORD` 會讓所有裝置登出。

## 不要放進 repo

`reading-import.json` 和 `reading-backup-*.json` 是你的心得，`.gitignore` 已經擋掉。

## 在電腦上跑

```
npm install
echo "APP_PASSWORD=自己取一個" > .dev.vars
npm run dev
npm test
```

## 檔案

- `src/worker.js`：登入、存取資料
- `src/books.js`：用 ISBN 查國圖、Google Books、Open Library
- `public/app.js`、`app.css`：手機畫面
- `public/sw.js`：離線快取（只快取程式和圖片，不快取心得）

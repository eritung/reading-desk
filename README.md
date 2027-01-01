# 讀書桌

自己用的讀書紀錄 app：掃書背條碼、記短句和佳句、寫長心得。跑在 Cloudflare Workers，資料存在 D1。

## 第一次部署

1. 程式放在 GitHub repo（公開也可以，裡面沒有任何心得、密碼或金鑰）。
2. Cloudflare 後台 → Workers & Pages → Create → Import a repository，選這個 repo。指令用預設值（`npx wrangler deploy`）。第一次部署會自動建立資料庫。
3. 用手機打開 Worker 的網址，第一次會請你取一組密碼。**部署好就馬上設定**，先設定的人就是主人。
4. 右上角 Aa → 匯入備份或 Notion 紀錄，選 `reading-import.json`。iPhone 用 Safari 的分享 →「加入主畫面」。

誰都能看書櫃和心得；新增、修改、刪除要登入。

想用 Google Books 查書，到 Settings → Variables and Secrets（Build 區塊**外面**那一個）新增 Secret `GOOGLE_BOOKS_API_KEY`。

忘記密碼：Cloudflare 後台 → D1 → reading-desk → Console 執行 `DELETE FROM owner;`，再打開 app 重新設定。書和心得不會不見。

## 不要放進 repo

`reading-import.json` 和 `reading-backup-*.json` 是你的心得，`.gitignore` 已經擋掉。

## 在電腦上跑

```
npm install
npm run dev
npm test
```

## 檔案

- `src/worker.js`：登入、存取資料（誰都能讀，主人能寫）
- `src/books.js`：用 ISBN 查國圖、Google Books、Open Library
- `public/app.js`、`app.css`：手機畫面
- `public/sw.js`：離線快取（只快取程式和圖片，不快取心得）

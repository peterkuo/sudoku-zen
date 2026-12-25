# 專案交接（sudoku-zen）

## 目標與使用情境
- **Sudoku Zen（純淨數獨）**：零廣告、無體力限制、大字高對比護眼數獨，兼顧長輩與重度玩家。
- 全裝置適用（行動裝置優先，手機 390×844 與桌面 1280×800 均完整可用；桌面支援全鍵盤操作）。
- 最大賣點：**純前端保證唯一解**＋**兩段式人類邏輯提示教練**（先指出觀察區域與阻擋格，再白話解釋宮內／行列排除、唯一餘數、指向數對或顯性數對，不直接破梗答案）。

## 使用者已確認的偏好、專案例外及原因
- 當次明確全權授權一條龍執行：建立專案、實作 `v001 · Beta`、自動化驗收、本機 Git 提交、建立/推送 `peterkuo/sudoku-zen` 公開儲存庫、啟用 GitHub Pages、同步 Local 清單與公開清單 `webApps`。
- Beta 雙語例外：介面先提供 `en` 與 `zh-TW`，其餘語系按首選語言嚴格退回英文；公開目錄 18 語系名稱全數填妥。
- 分享按鈕（R053）：置於主頁與結算彈窗，分享連結僅含題面與難度 `#p=<81>&d=<diff>`。

## 檔案分工、資料保存、版本與快取機制
- 核心引擎：`sudoku.js`（純函數、零依賴，含 MRV 位元遮罩解題、唯一解檢查、180° 對稱挖空生成、邏輯難度評分與人類邏輯教練）。
- 介面與狀態：`index.html`、`style.css`、`app.js`、`locales.js`。
- 離線與更新：`sw.js`（`browser` / `manual` 快取隔離）、`download.js`（`Ctrl/⌘+S` 固定版單檔下載）、`versions.js`（歷史版本隨需載入）、`site.js`（手動更新保護＋GoatCounter `/sudoku-zen/`）。
- 資料保存：`localStorage` 包裝 `try/catch`＋`schemaVersion: 1`，鍵名為 `sudoku-zen.state.v1`、`sudoku-zen.prefs.v1`、`sudoku-zen.language`。
- 版本：`version.js` 為 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta by TaiOne`。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（內聯 CSS + `version.js` + `locales.js` + `sudoku.js` + `app.js` + MIT `LICENSE`）。
- 全部程式、圖示（`tools/icons.mjs` 程序生成）、文案均為原創，MIT 授權（© 2026 TaiOne）。

## 本次更新的通用偏好與範本同步狀態
- 已採用 `webapp-kit` 最新範本建立並補強 R042 署名／清單連結、R034 粗體分段說明、R053 主頁分享、防禦性 `localStorage` 與全域錯誤逃生提示條、零外部 CDN、OG 預覽卡、`#language` 防截字。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- 待發布流程完成後更新。

## 本機預覽、測試、建置及發布指令
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/sudoku-zen`（公開，`main` 根目錄）
- 正式網址：`https://peterkuo.github.io/sudoku-zen/`

## 如何查核線上版本與本機待發布內容
- 正式站 `version.js` 與頁首 `v001 · Beta by TaiOne`。

## 統計、搜尋驗證及索引狀態
- GoatCounter 固定端點 `https://taione.goatcounter.com/count`，固定路徑 `/sudoku-zen/`，排除參數／片段／本機／離線檔。
- Google Search Console 尚未逐案設定驗證標籤。

## 已測項目與結果、實機待測項目
- 自動化測試完成後於最終報告更新。
- 實機待測：iPhone Safari 加入主畫面與頂端安全區清晰度、Android Chrome 安裝與觸控手感、長輩實際字級閱讀感受。

## 已知限制與下一步
- Beta 期僅提供中英雙語 UI；轉正時可補齊其餘 16 語系 UI 翻譯並納入使用者試玩後的微調建議。
- 極端專家局若超出「宮內／行列排除、唯一餘數、指向數對、顯性數對」，教練會先引導候選數最少的一格再提供解答。
- 當前 `gh` CLI token 未含 `workflow` scope，因此首次推送不含 `.github/workflows/verify.yml`（本機已完整通過 `node --test tools/verify.mjs` 與無頭瀏覽器煙霧測試）；日後若補充 `workflow` scope 可再啟用 GitHub Actions CI。

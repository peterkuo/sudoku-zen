# sudoku-zen 專案規則

此為獨立的 GitHub Pages Web App。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節。無法存取時，讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案的具體例外優先。用繁體中文（台灣）溝通。

- 開工固定順序：`README.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md`（必先讀完第一、二層）→ `docs/RIGHTS.md` 與 Git 工作區；預設嚴格隔離不讀其他專案。
- 版號格式為 `v001`、`v002`…；目前為 `v001 · Beta`（`version.js` 仍維持 `const RELEASE = 'v001';`，頁首低調顯示 `v001 · Beta by TaiOne`）。
- 預覽與打包：`node tools/prepare-preview.mjs`；測試：`node --test tools/verify.mjs`；預覽伺服器：`node tools/preview.mjs`。
- 發布：`node tools/publish.mjs`（只在乾淨 `main`、已驗證預覽版號與遠端後執行）。

## 本專案特有需求與例外

- **Beta 雙語範圍**：`v001 · Beta` 依使用者授權先提供完整 **繁體中文（台灣）＋英文** 介面（其餘語系按嚴格首選語言規則退回英文）；`tools/directory-names.json` 已填妥完整 18 語系名稱。轉正前視需求補齊其餘 16 語系 UI 翻譯。
- **R053 分享歸類**：屬「互動／帶題目參數分享型」App，分享按鈕置於主頁（與解題完成彈窗），以 `#p=<81 digits>&d=<diff>` 分享目前題目，不覆蓋他人進行中進度。
- **R042 署名與連結**：頁首 `v001 · Beta by TaiOne` 為純文字可選取、不可點擊；「？」底部提供另開分頁的 `https://peterkuo.github.io/webApps/` 連結；`offline.html` 僅允許此單一外部原生連結，零執行期外部資源或 CDN。
- **無聲音訊**：本工具純靜音運作，未使用 Web Audio 或任何防休眠音訊。

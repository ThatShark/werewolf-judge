---
description: 執行完整 Vitest 單元測試、TypeScript 與 Vite 打包驗證，並推送至 GitHub Pages
---

# 一鍵驗證與上線流程

請依序執行以下步驟，任一步驟失敗即停止並回報錯誤原因：

1. **執行全量單元測試**：
   執行 `npm.cmd run test`，確認所有測試檔與斷言皆 100% 通過。
2. **執行型別檢查與正式打包**：
   執行 `npm.cmd run build`，確認 TypeScript 編譯與 Vite 建置零錯誤。
3. **檢查變更狀態**：
   執行 `git status` 與 `git diff --stat`，確認無誤刪檔案或殘留暫存檔。
4. **提交並推送部署**：
   執行 `git add -A`，使用清楚的 Conventional Commits 訊息執行 `git commit`，最後執行 `git push` 更新遠端儲存庫與 GitHub Pages。
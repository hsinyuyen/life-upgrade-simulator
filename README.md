# Fitness Log

個人用的訓練 + 飲食紀錄 App（React + Vite + Capacitor）。沒有登入畫面，只有兩個功能：**Workout** 與 **Diet**。

舊版（遊戲化 / 多功能 / 單一大文件儲存）封存在 git tag / branch `legacy-v1`。

## 儲存設計（為什麼不會再掉紀錄）

| 原則 | 做法 |
| --- | --- |
| 手機本機資料庫是唯一真相 | 所有紀錄先寫進 IndexedDB（Dexie），畫面用 live query 直接讀資料庫，不存在「畫面上的副本」 |
| 一筆紀錄 = 一個 row | 新增/修改一筆只寫那一筆，不可能蓋掉其他紀錄，也沒有 Firestore 1 MiB 單文件上限 |
| 單一寫入出口 | 只有 `src/db/repo.ts` 會寫資料庫；失敗一定跳出錯誤並丟出例外，不會靜默 |
| 進行中的訓練即時暫存 | 每組輸入 250ms 內寫進草稿（`drafts`），關掉/被殺掉 App 也在；完成訓練時「存訓練 + 標記課表 + 刪草稿」是同一個 transaction |
| 雲端只是鏡像 | `src/db/syncEngine.ts` 逐筆同步到 `users/{uid}/{table}/{id}`，以 `updatedAt` 逐筆比較（last-write-wins）；同步失敗不會動本機資料；沒網路時照常記錄、連線後自動補傳 |
| 刪除是軟刪除 | 留下 tombstone，刪除也會同步 |
| PR / e1RM 不存檔 | 由歷史紀錄即時計算，不會過期或被寫壞 |

## 開發

```bash
npm install
npm run dev        # http://localhost:3002
npm test           # 單元測試（資料層 / 同步 / 備份 / 遷移 / 領域邏輯）
npm run typecheck
npm run build
npm run cap:sync   # build + 同步到 Android 專案
```

- `VITE_GEMINI_API_KEY`（`.env.local`，選填）：食物「搜尋」用 Gemini；沒設定就改用 Open Food Facts。

## 第一次使用 / 遷移舊資料

1. 開 App → 設定 →「連接雲端」，輸入原本的 Email / 密碼（只需一次，之後自動保持登入）。
2. 設定 →「匯入舊版資料」，選舊版匯出的檔（`legacy-export/<uid>.json`，由 `node scripts/export-legacy.cjs` 產生）。
   匯入是冪等的：重複匯入不會產生重複資料，也不會蓋掉之後的修改。
3. 資料會自動同步到雲端；在其他裝置連接雲端後會自動拉下來。

## 結構

```
src/
  db/         資料層：database / repo（唯一寫入出口）/ readModel+hooks（讀取）/ syncEngine / backup
  domain/     純邏輯：訓練進階、營養計算、課表進度、日期（皆有測試）
  features/   workout/ diet/ settings/ 畫面
  migration/  舊版資料 → 新結構
  data/       內建課表與固定餐
tests/        對應的單元測試
```

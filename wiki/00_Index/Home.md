---
name: Home
description: Wiki 主入口，連到所有頂層 MOC
type: moc
tags: [moc, index, home]
status: active
created: 2026-04-29
---

# Home

> Edward 的健身 / 飲食知識 Wiki — 從這裡開始。

## 兩大主題

- 🏋️ [[Workout_MOC]] — 訓練原理、動作庫、計畫、日誌
- 🥩 [[Diet_MOC]] — 飲食原理、食物庫、計畫、日誌

## 系統文件

- 📜 [[Iteration_Log]] — 整體觀念演進史
- 📋 [[Weekly_Review_Template]] — 每週貼給 coach 的覆盤模板
- 📁 `99_Templates/` — 可套用的模板集合

## 工作流程速查

```
觀察 Logs ──┐
            ├──► 反思（在 Plans 內紀錄）──► 更新 Principles ──► 修訂 Plans ──► 執行 ──► 觀察 Logs
讀 Principles ┘
```

## Dataview：最近更新

```dataview
TABLE file.mtime AS "最後修改", type AS "類型", status AS "狀態"
FROM "01_Workout" OR "02_Diet" OR "03_Iterations"
WHERE file.name != "Home"
SORT file.mtime DESC
LIMIT 10
```

## Dataview：所有 MOC

```dataview
LIST
FROM #moc
SORT file.name ASC
```

---

## 迭代記錄

- **v1 (2026-04-29)** — 初版骨架建立。Workout / Diet 雙主軸，四層架構（原理 / 元件 / 計畫 / 日誌）。

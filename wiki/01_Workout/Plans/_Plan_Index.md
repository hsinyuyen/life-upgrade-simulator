---
name: Workout Plan Index
description: 訓練計畫總覽，依 phase 分類
type: index
tags: [workout, plan, index]
status: active
created: 2026-04-29
---

# 🗓️ Workout Plan Index

> 所有訓練計畫的總覽。**舊計畫不刪**，改 status 為 `archived`，以便日後比對哪一版最有效。

## 計畫狀態流轉
```
draft（規劃中）→ active（執行中）→ archived（封存，已被新版取代）
                                  ↘ aborted（中途放棄，要寫原因）
```

## Dataview：所有計畫

```dataview
TABLE phase AS "週期", status AS "狀態", start_date AS "開始", end_date AS "結束", file.mtime AS "最後修改"
FROM "01_Workout/Plans"
WHERE type = "workout-plan"
SORT status ASC, start_date DESC
```

## Dataview：當前執行的計畫

```dataview
LIST
FROM "01_Workout/Plans"
WHERE type = "workout-plan" AND status = "active"
```

## 新增計畫的步驟
1. 從 [[../../99_Templates/Workout_Plan_Template]] 複製。
2. 命名建議：`YYYY-MM_Phase_目標.md`，如 `2026-05_Bulk_Upper_Specialization.md`。
3. 把舊的 active 計畫 status 改為 `archived`。
4. 在新計畫的「迭代記錄」寫清楚：**為什麼從上一版換到這版**。

## 已建立的計畫

- [[Current_Cycle]]（範例 / 模板）

---

## 迭代記錄
- **v1 (2026-04-29)** — 初版。

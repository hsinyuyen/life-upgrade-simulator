---
name: Diet Plan Index
description: 飲食計畫總覽，依 phase 分類
type: index
tags: [diet, plan, index]
status: active
created: 2026-04-29
---

# 🍱 Diet Plan Index

> 所有飲食計畫的總覽。**舊計畫不刪**，改 status 為 `archived`。

## Dataview：所有計畫

```dataview
TABLE phase AS "週期", calories AS "目標熱量", protein_g AS "P", carbs_g AS "C", fat_g AS "F", status AS "狀態"
FROM "02_Diet/Plans"
WHERE type = "diet-plan"
SORT status ASC, start_date DESC
```

## Dataview：當前執行的飲食計畫

```dataview
LIST
FROM "02_Diet/Plans"
WHERE type = "diet-plan" AND status = "active"
```

## 新增計畫
從 [[../../99_Templates/Diet_Plan_Template]] 複製，命名 `YYYY-MM_Phase_主軸.md`。

## 已建立的計畫
- [[Current_Diet]]（範例）

---

## 迭代記錄
- **v1 (2026-04-29)** — 初版。

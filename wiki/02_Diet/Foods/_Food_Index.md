---
name: Food Index
description: 個人化食物資料庫索引
type: index
tags: [diet, food, index]
status: active
created: 2026-04-29
---

# 🥗 Food Index

> 食物庫的目的：建立**你常吃的食物**的營養資料，後續飲食計畫與日誌可以快速套用。

## 新增食物的步驟
1. 從 [[../../99_Templates/Food_Template]] 複製。
2. 必填：`name`、`category`、`per_100g_kcal`、`per_100g_protein`、`per_100g_carbs`、`per_100g_fat`。
3. 可選：`cost_per_100g`、`shopping_source`、`prep_time_min`。

## Dataview：所有食物（依分類）

```dataview
TABLE
  category AS "類別",
  per_100g_kcal AS "kcal/100g",
  per_100g_protein AS "P/100g",
  per_100g_carbs AS "C/100g",
  per_100g_fat AS "F/100g"
FROM "02_Diet/Foods"
WHERE type = "food"
SORT category ASC, per_100g_protein DESC
```

## Dataview：高蛋白來源（>15g/100g）

```dataview
TABLE per_100g_protein AS "P/100g", per_100g_kcal AS "kcal/100g"
FROM "02_Diet/Foods"
WHERE type = "food" AND per_100g_protein > 15
SORT per_100g_protein DESC
```

## Dataview：CP 值排序（每塊蛋白成本）

```dataview
TABLE
  per_100g_protein AS "P/100g",
  cost_per_100g AS "$/100g",
  round(cost_per_100g / per_100g_protein, 2) AS "$/g 蛋白"
FROM "02_Diet/Foods"
WHERE type = "food" AND per_100g_protein > 0 AND cost_per_100g > 0
SORT round(cost_per_100g / per_100g_protein, 2) ASC
```

---

## 迭代記錄
- **v1 (2026-04-29)** — 初版，骨架。先建模板，未來把常吃的食物逐一補入。

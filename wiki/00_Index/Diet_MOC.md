---
name: Diet MOC
description: 飲食主題的 Map of Content
type: moc
tags: [moc, diet]
status: active
created: 2026-04-29
---

# 🥩 Diet MOC

> 飲食的**為什麼 → 怎麼做 → 做什麼 → 做了什麼**四層思考。

## 四層結構

| 層級 | 路徑 | 角色 |
|---|---|---|
| 原理 | `02_Diet/Principles/` | 營養學基本面 |
| 食物 | `02_Diet/Foods/` | 個人化食物資料庫 |
| 計畫 | `02_Diet/Plans/` | 當期飲食策略 |
| 日誌 | `02_Diet/Logs/` | 實際攝取紀錄 |

## 1. Principles（核心原理）

**核心觀念**
- [[Energy_Balance]] — 熱量平衡（增/減重的根本機制）
- [[Macronutrients]] — 巨量營養素（蛋白質 / 碳水 / 脂肪比例）
- [[Bulk_Cut_Recomp]] — 增肌、減脂、體重維持的策略選擇
- [[Meal_Timing]] — 用餐時機（訓練前後、空腹有用嗎？）

**進階觀念（v1.1 新增）**
- [[Minimum_Effective_Dose]] — 沒能力細算熱量時的飲食最低標（5 條做到就 80% OK）

## 2. Foods（食物庫）

- [[_Food_Index]] — 食物索引（依 P/C/F 與成本排序）

## 3. Plans（飲食計畫）

- [[_Plan_Index|飲食計畫索引]]
- 當期：[[Current_Diet]]

## 4. Logs（飲食日誌）

- [[_Log_Index|飲食日誌索引]]

## Dataview：所有飲食原理

```dataview
TABLE summary AS "重點", status AS "狀態"
FROM "02_Diet/Principles"
SORT file.name ASC
```

## Dataview：當期飲食計畫

```dataview
TABLE phase AS "週期", calories AS "目標熱量", protein_g AS "蛋白質g"
FROM "02_Diet/Plans"
WHERE type = "diet-plan" AND status = "active"
```

---

## 迭代記錄

- **v1.1 (2026-04-29)** — 新增 [[Minimum_Effective_Dose]]。對應 [[../01_Workout/Principles/Adaptive_Execution|訓練端的 Tier C]]，給「沒心力細算熱量」時的可執行框架。
- **v1 (2026-04-29)** — 與 Workout MOC 鏡射成四層結構，方便互相對應（例如 Bulk 期的 Workout Plan 應對應 Bulk 期的 Diet Plan）。

---
name: Workout MOC
description: 訓練主題的 Map of Content
type: moc
tags: [moc, workout]
status: active
created: 2026-04-29
---

# 🏋️ Workout MOC

> 訓練的**為什麼 → 怎麼做 → 做什麼 → 做了什麼**四層思考。

## 四層結構

| 層級 | 路徑 | 角色 | 心法 |
|---|---|---|---|
| 原理 | `01_Workout/Principles/` | 為什麼 | 長期不變、可遷移 |
| 動作 | `01_Workout/Exercises/` | 怎麼做 | 一動作一頁，含技術重點 |
| 計畫 | `01_Workout/Plans/` | 做什麼 | 當期執行版本，會被取代 |
| 日誌 | `01_Workout/Logs/` | 做了什麼 | 客觀資料，不修改 |

## 1. Principles（核心原理）

**核心觀念**
- [[Progressive_Overload]] — 漸進式超負荷（為什麼一定要慢慢加重）
- [[RPE_RIR]] — 主觀強度量表（怎麼量「這組多累」）
- [[Volume_Intensity_Frequency]] — 訓練量、強度、頻率三角
- [[Periodization_and_Deload]] — 週期化與減載（為什麼要安排休息週）

**進階觀念（v1.1 新增）**
- [[Progress_Indicators_by_Tier]] — 各 tier 的進步指標（重量 vs reps vs RPE）
- [[Adaptive_Execution]] — 30-40 歲彈性執行框架（Three-Tier Day + 漏練決策樹）

## 2. Exercises（動作庫）

- [[_Exercise_Index]] — 動作總覽（自動列表）
- 範例：[[Bench_Press]]

## 3. Plans（訓練計畫）

- [[_Plan_Index]] — 計畫總覽
- 當期：[[Current_Cycle]]

## 4. Logs（訓練日誌）

- [[_Log_Index|訓練日誌索引]]

## Dataview：所有訓練原理

```dataview
TABLE summary AS "重點", status AS "狀態"
FROM "01_Workout/Principles"
SORT file.name ASC
```

## Dataview：所有訓練計畫（依 phase 分組）

```dataview
TABLE phase AS "週期", status AS "狀態", file.mtime AS "最後修改"
FROM "01_Workout/Plans"
WHERE type = "plan"
SORT phase ASC
```

---

## 迭代記錄

- **v1.1 (2026-04-29)** — 新增 [[Adaptive_Execution]] 與 [[Progress_Indicators_by_Tier]] 兩篇進階觀念。前者源自「課表負擔過重」諮詢，後者源自「重量 vs reps 哪個重要」的觀念辯論。
- **v1 (2026-04-29)** — 採四層分類（Principles / Exercises / Plans / Logs）。靈感參考 self_game 既有的 `training.md`（Smart Training Architect），預留與其 Logic Core / LLM Layer 整合空間。

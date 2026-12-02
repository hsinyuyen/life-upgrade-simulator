---
name: <% tp.file.title %>
description: 
type: body-log
tags: [diet, log, body, body-composition]
date: <% tp.date.now("YYYY-MM-DD") %>
weight_kg: null
body_fat_pct: null
muscle_kg: null
lbm_kg: null
fat_mass_kg: null
measurement_method: 
created: <% tp.date.now("YYYY-MM-DD HH:mm") %>
---

# <% tp.file.title %>

## 客觀數據（測量值）
| 項目 | 值 | 單位 |
|---|---|---|
| 體重 |  | kg |
| 體脂率 |  | % |
| 肌肉量 |  | kg |
| 量測方法 |  | (InBody / 居家 BIA / DXA / Caliper) |
| 量測時段 |  | (晨起空腹排便後 / 隨機) |

## 衍生數據（自動計算）
- **LBM（淨體重）** = 體重 × (1 − 體脂率) = ___ kg
- **脂肪質量** = 體重 × 體脂率 = ___ kg
- **BMR (Katch-McArdle)** = 370 + 21.6 × LBM = ___ kcal

## 與上次比較
> 首筆紀錄無比較。後續紀錄填入：
- 體重變化：±__ kg（__ 天）
- 體脂變化：±__%
- 肌肉變化：±__ kg

## 主觀備註
- 心情 / 訓練狀態 / 飲食執行率：

---

## 迭代記錄
- **v1 (<% tp.date.now("YYYY-MM-DD") %>)** — Body Log 為純客觀紀錄，不再迭代。

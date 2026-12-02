---
name: <% tp.file.title %>
description: 
type: diet-log
tags: [diet, log]
date: <% tp.date.now("YYYY-MM-DD") %>
total_kcal: null
total_protein: null
total_carbs: null
total_fat: null
total_fiber: null
weight_kg: null
hunger_score: null
energy_score: null
created: <% tp.date.now("YYYY-MM-DD HH:mm") %>
---

# <% tp.file.title %>

## 概要
- **日期**：
- **體重（早起空腹）**：__ kg
- **飢餓感（1-5）**：__
- **精神狀態（1-5）**：__

## 攝取紀錄

| 餐次 | 食物 | 份量 | kcal | P | C | F |
|---|---|---|---|---|---|---|
| 早 |  |  |  |  |  |  |
| 午 |  |  |  |  |  |  |
| 訓前 |  |  |  |  |  |  |
| 晚 |  |  |  |  |  |  |
| **合計** |  |  |  |  |  |  |

## 達標檢查
- [ ] 蛋白質達標
- [ ] 熱量在 ±100 kcal 內
- [ ] 纖維 ≥ 25g
- [ ] 飲水 ≥ 2L

## 主觀備註


---

## 迭代記錄
- **v1 (<% tp.date.now("YYYY-MM-DD") %>)** — Log 為純客觀紀錄，不再迭代。

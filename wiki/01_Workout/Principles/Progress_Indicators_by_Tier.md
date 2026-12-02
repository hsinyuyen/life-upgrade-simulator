---
name: Progress Indicators by Tier
description: 不同動作類型看不同進步指標 — 重量、reps、RPE 各有適用場域
type: principle
tags: [workout, principle, progress, hypertrophy, strength, tier]
summary: Primary 看 e1RM, Secondary 看雙重進階, Isolation 看同重量下 RPE 下降
status: active
created: 2026-04-29
---

# Progress Indicators by Tier｜各 Tier 的進步指標

## TL;DR
> 「能舉的重量有沒有上升」是 strength 的好指標，**但不是肌肥大的好指標**。三個 [[Volume_Intensity_Frequency|tier]] 看不同的東西。

## 為什麼這個觀念重要

直覺常說：「我這個月變強了嗎？看 bench press 多了幾 kg。」這個直覺對 compound 動作大致對，但**對 isolation 動作會嚴重誤判進步**。

問題的根源：**strength 與 hypertrophy 是兩條相關但不重疊的軌道**：

- **strength gain**：1RM 提升 = 神經適應 + 肌肉量。
- **hypertrophy**：肌肉橫切面積增大。

兩個常見的反例可以說明：

### 反例 1：純神經訓練（strength↑ 但 hypertrophy≈0）
Bench Press 從 100kg×5 → 110kg×3。重量飆 10%、e1RM 飆，但 volume 與 reps 沒增加 — 肌肥大刺激其實**沒上升**。這是力量提升不等於肌肥大的典型。

### 反例 2：純肌肥大 isolation（hypertrophy↑ 但 strength↑ 慢）
Bicep curl 從 12kg×12 → 14kg×12。重量「只」上升 17%，但二頭圍度可能 5-8%。**這個成長被「重量」這個指標低估了**。

## Compound 動作 vs Isolation 動作

### Compound（如 squat, deadlift, bench, OHP, row）
- 重量上限 = 整個運動鏈最弱環節決定。
- 重量提升 → 可以合理推論該肌肉群一起變強。
- **「重量上升」是好指標**。

### Isolation（如 lateral raise, bicep curl, leg curl）
- 重量上限**容易碰到「除肌肉外的限制」**：手腕承受度、肩胛穩定、姿勢代償。
- 8kg lateral raise 上升到 14kg 不一定代表中三角變強 1.75 倍 — 可能是穩定肌、技術、squeeze 變好。
- 世界紀錄 lateral raise 不是 50kg、是用「擺盪 + 借力」做到的 30kg。**追重量沒意義**。
- 真實進步指標：**「在同樣 form、同樣節奏下，10 下的 RPE 從 8 變成 7」**。

## 三個 tier 看的指標

| Tier | rep 區間 | 主要進步指標 | 次要指標 | 別看 |
|---|---|---|---|---|
| **[[Volume_Intensity_Frequency\|Primary]]** | 4-6 | 重量 + e1RM | 動作品質 | 純 reps |
| **[[Volume_Intensity_Frequency\|Secondary]]** | 8-12 | 重量 + reps（[[Progressive_Overload\|雙重進階]]） | RPE 下降 | 圍度（短期） |
| **[[Volume_Intensity_Frequency\|Isolation]]** | 12-15 | 同重量 RPE 下降、reps 增加 | 圍度 | 重量本身 |

換句話說：**「重點是能負荷的重量有沒有上升」這句話 100% 適用 Primary、70% 適用 Secondary、30% 適用 Isolation**。

## Volume 也要打折扣

「總訓練容量」是另一個常被誤用的指標。前面提過的「[[Adaptive_Execution|垃圾容量]]」問題——

如果 5×15 但後 5 下 form 崩、力竭爆心率：
- 紙上 volume = 5 × 15 = 75 reps × weight
- 有效 volume ≈ 5 × 10（form 完整的部分）

**Volume 只在「form 完整 + 接近力竭」的條件下才線性**。否則容易自我感覺良好。

判斷一組是否「有效 reps」：
- bar speed 是否大幅下降（過半 → 是）
- form 是否破壞核心模式（是 → 算到上一下停）
- isolation 動作可容忍稍微 form 走樣（stimulus 還在）；compound 不可（受傷風險）

## 實戰用法：每月看三組數字

如果想用「最少指標但最有效」追進步：

1. **Primary 動作**：每月看 **e1RM 是否提升**（系統自動算）。每月 +2-3% = 優秀。
2. **Secondary 動作**：每月看 **同重量能做的 reps 是否提升**。8 reps → 10 reps 在 6 週內達成 = 該加重了。
3. **Isolation 動作**：每月看 **「12 reps RPE 8」是否變成「12 reps RPE 7」**。如果是，下個月加 1-2kg。

這三個就夠看出整體 mesocycle 的方向。

## 與系統的對接

self_game app 的 trainingEngine 已經實作這個哲學：
- `getNextStep()` 對 Primary 用低 reps 高重量，對 Isolation 用高 reps 低重量。
- 每個動作都計算 e1RM，但 e1RM 對 Primary 最有意義、對 Isolation 只是參考。
- [[Progressive_Overload|雙重進階]]邏輯主導 Secondary。

## 與其他原理的關係
- 進步指標的選擇是 [[Progressive_Overload|漸進式超負荷]]的「監測層」。
- Tier 的 rep 區間在 [[Volume_Intensity_Frequency]] 定義。
- 主觀指標靠 [[RPE_RIR|RPE]]。
- 沒進步時的退路在 [[Periodization_and_Deload|減載]]或 [[Adaptive_Execution|彈性執行]]。

---

## 個人筆記
<!-- 你過去最常用什麼指標看進步？哪一個 tier 你常看錯指標？ -->

## 迭代記錄
- **v1 (2026-04-29)** — 初版。源自一次「重量 vs reps 哪個重要」的觀念辯論。澄清 strength 與 hypertrophy 是兩條軌道。

---
name: Periodization and Deload
description: 週期化與減載 — 為什麼一直 push 反而會退步
type: principle
tags: [workout, principle, recovery, periodization]
summary: 訓練 = 有計畫的疲勞累積，週期化 = 計畫怎麼累積、怎麼釋放
status: skeleton
created: 2026-04-29
---

# Periodization and Deload｜週期化與減載

## TL;DR
- **訓練 = 累積疲勞 + 累積適應**。前者快、後者慢。
- 不安排減載，疲勞會先到達上限，掩蓋掉適應的成果（看起來像「退步」）。
- 週期化 = 主動安排「累積」與「釋放」的節奏。

## 三種主流週期化模型

### 1. Linear Periodization（線性週期）
強度逐步上升，volume 逐步下降。
- 適合：新手 / 有明確賽季的力量舉選手。
- 缺點：週期太長，肌肥大效率不高。

### 2. Block Periodization（區塊週期）
分成 Hypertrophy → Strength → Peak 三塊，每塊 4-6 週。
- 適合：中階以上、目標明確（如比賽）。
- 與 self_game 的 `current_cycle.phase` 對應：Bulk / Cut / Recomp 概念類似。

### 3. Daily Undulating Periodization（DUP）
同一週內混不同 rep 區間（如週一 5×5、週三 3×10、週五 4×8）。
- 適合：長期穩定訓練者，能避免單一 rep 區間的適應。
- 缺點：programming 複雜度高。

## Deload（減載）

### 何時該 Deload
觸發條件（任一即可）：
- 連續 2 週主菜動作沒進步。
- [[RPE_RIR|RPE]] 主觀飆高但 reps 沒增加。
- 睡眠 / 食慾 / 心情明顯變差。
- 關節有非肌肉性的酸痛。
- 累積 4-6 週高強度訓練（預防性減載）。

### Deload 怎麼做
| 變數 | 減載操作 |
|---|---|
| Load | 70-80% 平常重量 |
| Volume | 50-60% 平常組數 |
| Intensity | RPE ≤ 6 |
| Frequency | 維持或略降 |
| 時長 | 通常 1 週 |

### Deload 不是休息週
完全不練 ≠ 減載。減載是「**用低刺激維持神經適應 + 主動恢復**」。完全停練 7 天，回來時技術手感會明顯掉。

## 與 self_game STA 的對接
[training.md](../../../training.md) 的 Logic Core 規則：
```
if rpe >= 10 or fatigue_score > 8:
    return DELOAD(weight × 0.8, sets × 0.5)
```
這是被動觸發的減載；本頁建議再加一個**主動的預防性減載**（每 5-6 週強制安排一次）。

---

## 個人筆記
<!-- 你的個人疲勞訊號是什麼？睡眠？食慾？訓練心情？ -->

## 迭代記錄

- **v1 (2026-04-29)** — 初版，骨架。三種週期化模型 + 主動 / 被動減載觀念。

---
name: Wiki README
description: 如何開啟與使用此 Wiki Vault 的指引
type: meta
created: 2026-04-29
---

# Self Game Wiki

這是 Edward 的個人化健身 / 飲食知識庫，採 **Obsidian Vault** 結構設計。
目的是：把「Workout Plan」與「Diet Plan」拆解為**可迭代、可連結、可查詢**的知識節點。

## 如何開啟

1. 安裝 [Obsidian](https://obsidian.md/)。
2. **Open folder as vault** → 選擇 `self_game/wiki/`（也就是這個資料夾）。
3. 到 `Settings → Community plugins → Turn on community plugins`。
4. 安裝以下兩個外掛（必裝）：
   - **Dataview**：所有 `_*_Index.md` 檔的自動列表都依賴它。
   - **Templater**：`99_Templates/` 內的模板可一鍵套用。

## 結構總覽

```
wiki/
├── 00_Index/         主入口 MOC
├── 01_Workout/       訓練知識體系
│   ├── Principles/   訓練原理（為什麼這樣做）
│   ├── Exercises/    動作庫（怎麼做）
│   ├── Plans/        訓練計畫（一週做什麼）
│   └── Logs/         訓練日誌（實際做了什麼）
├── 02_Diet/          飲食知識體系（同樣四層）
├── 03_Iterations/    觀念演進紀錄
└── 99_Templates/     可重用模板
```

## 設計原則

1. **觀念 vs. 計畫分離**：Principles 是長期不變的觀念骨架，Plans 是會迭代的當期執行版本。
2. **Wikilink 優先**：用 `[[Bench Press]]` 而非貼網址，讓 Obsidian Graph View 能視覺化整個知識網。
3. **YAML frontmatter 是查詢索引**：每個檔頂部的 `type / tags / status / phase` 是給 Dataview 用的。
4. **每個重要頁底部都有「迭代記錄」**：強迫自己留下「為什麼從 v1 改到 v2」。

## 從哪開始？

打開 [[Home]] → 依興趣進 [[Workout_MOC]] 或 [[Diet_MOC]]。

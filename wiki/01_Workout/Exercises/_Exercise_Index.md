---
name: Exercise Index
description: 動作庫總索引，自動列出所有動作頁
type: index
tags: [workout, exercise, index]
status: active
created: 2026-04-29
---

# 🏋️ Exercise Index

> 動作庫的自動索引。每個新動作頁要在 frontmatter 加 `type: exercise`，這頁會自動收錄。

## 新增動作的步驟
1. 從 [[../../99_Templates/Exercise_Template]] 複製。
2. 填入 `name`、`muscle_primary`、`muscle_secondary`、`equipment`、`movement_pattern`。
3. 存到 `01_Workout/Exercises/`。

## Dataview：所有動作（依主要肌群分組）

```dataview
TABLE muscle_primary AS "主要肌群", muscle_secondary AS "次要肌群", equipment AS "器材", movement_pattern AS "動作模式"
FROM "01_Workout/Exercises"
WHERE type = "exercise"
SORT muscle_primary ASC, file.name ASC
```

## Dataview：複合動作（compound）

```dataview
LIST
FROM "01_Workout/Exercises"
WHERE type = "exercise" AND contains(tags, "compound")
SORT file.name ASC
```

## Dataview：孤立動作（isolation）

```dataview
LIST
FROM "01_Workout/Exercises"
WHERE type = "exercise" AND contains(tags, "isolation")
SORT file.name ASC
```

## 已建立的動作

- [[Bench_Press]]（範例）

---

## 迭代記錄
- **v1 (2026-04-29)** — 初版，採 Dataview 自動列表。後續可加「按 PR 排序」、「按使用頻率排序」等查詢。

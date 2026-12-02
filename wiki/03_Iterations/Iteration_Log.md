---
name: Iteration Log
description: 整個 Wiki 的觀念演進紀錄（meta-level）
type: iteration-log
tags: [meta, iteration, history]
status: active
created: 2026-04-29
---

# 📜 Iteration Log｜Wiki 觀念演進紀錄

> 這頁記錄的是**整個 Wiki 結構與核心觀念**的演進，與單一頁面底部的「迭代記錄」不同層級。
> 單一頁面的迭代 = 局部修訂；本頁的迭代 = 整體典範轉移。

## 寫法建議
每次有「結構性」改動就寫一筆：
- 新增 / 刪除頂層分類。
- 改變整個原理體系（如從「五大原則」改為「三層思考」）。
- 切換工具或外掛（如從 Templater 改用 Dataview 計算）。
- 採用新文獻 / 教練的觀念框架。

---

## v1.4 — 2026-04-29｜Wiki ↔ App 雙向整合（Tier 切換 + Import 按鈕）

> Wiki 不再只是「文件」，與 self_game app 開始有真正的雙向接軌。

### App 結構新增
- **`ProgramExercise.tier`** 欄位（types.ts）：值為 `'core' | 'standard' | 'optional'`，控制 Adaptive Execution 的 A/B/C 切換顯示。
- **WorkoutPanel Tier 切換 UI**（components/WorkoutPanel.tsx）：今日計畫卡片上方加 [A/B/C] 三鍵，預設 A。切到 B 隱藏 optional、切到 C 只剩 core。「Load This Plan」會根據當前 tier 載入過濾後的動作。
- **AdminPanel Import 按鈕**（components/AdminPanel.tsx）：新增「Import Wiki Plan」按鈕，點下去把 16 週 cut mesocycle + diet + body log baseline 一次塞進 Firebase。含 `window.confirm` 防誤觸。
- **`data/initialPlan.ts`**：程式化生成完整 plan。動作模板含 `tier` 標記（core 必做、standard 中等、optional 全力）。第 8/16 週自動標 isDeload + 重量×0.8 + sets 砍半。

### 設計決策
- **Tier 是 ProgramExercise 的屬性，不是 ProgramDay 或 ProgramWeek 的屬性**。原因：同一天裡不同動作有不同 tier 重要性（Bench=core、Pec Deck=optional）。如果用 day-level tier 會強迫「整天降級」，失去細緻性。
- **Tier 預設邏輯**：`tier` 未指定時，依 exerciseType 推導（Primary→standard, Isolation→optional, Secondary→standard）。讓既有舊 program 也能 forward-compat。
- **「Import Wiki Plan」覆蓋而非合併**：訓練 program 與飲食 currentPlan 直接覆蓋；body logs 是 append（保留舊紀錄）。理由：plan 是「當前版本」概念，body log 是「歷史紀錄」概念。

### Wiki 結構新增
- [[../00_Index/Weekly_Review_Template|Weekly Review Template]]：每週日 Edward 複製貼回 cowork 給 coach 的固定格式（執行率 / Primary e1RM / 飲食達成 / 主觀感受 / 心肺進步 / 自由文字）。
- Home.md 加 link 到 Weekly Review Template 增加可發現性。

### 雙向接軌的意義
這是 Wiki 設計哲學的關鍵驗證：
- **Wiki 是觀念依據**（為什麼用 Three-Tier、為什麼 isolation 用 superset）
- **App 是執行紀錄**（實際做了什麼、e1RM 是多少）
- **以前**：Wiki 與 App 各自演化，靠人腦同步
- **現在**：`ProgramExercise.tier` 把 Wiki 的「彈性執行框架」具象化成 app 行為。Wiki 的觀念變動會直接影響 app UI（例如未來如果改成 4 個 tier，app 也要跟著改）

### 待後續處理
- [ ] **Edward 在 Windows 端跑 `npm run dev` 開 app**：去 AdminPanel 點「Import Wiki Plan」一鍵載入。
- [ ] 確認 import 後 WorkoutPanel 的「Today's Plan」顯示 Day 1 Upper Push、Tier 切換能用。
- [ ] 確認 DietPanel 顯示 macro 目標（2200/175/218/70）+ Body Log baseline。
- [ ] **第 1 週覆盤（2026-05-04 週日）** ：Edward 開 [[../00_Index/Weekly_Review_Template|Weekly Review Template]]，複製內容貼回 cowork 給 coach。
- [ ] 觀察 Tier B/C 實際使用率。如果 4 週後 C 從沒被用過，考慮把 Tier 簡化為 A/B 兩檔。
- [ ] geminiService 的 `programDesignerChat` 可考慮也讓 LLM 指定 `tier` 欄位（目前只有 import 進來的 plan 有 tier，LLM 生成的 plan 仍會 fallback 到 exerciseType 預設）。

### 已知限制
- App 沒實作 Cardio session 的 Zone 2 引導 — 心肺建設靠 Edward 自行記錄。未來可加「Cardio Tracker with Zone 2 timer」。
- Tier 切換目前只影響 UI 顯示，不影響 e1RM 計算或 progression engine。如果跑 Tier C 完成主菜，仍會被當成 valid session 紀錄。

### Wiki 規模統計（v1.4 後）
- 總檔案數：34
- Principle: 11 篇
- Plans: 4 個（含 archived 與 active）
- Logs: 3 筆（1 workout + 1 diet + 2 body）
- Templates: 7 個（新增 BodyLog + Weekly_Review）

---

## v1.3 — 2026-04-29｜首個 Active Plan 落地（Cut 16 週）

> 這是 Wiki 從「觀念骨架」過渡到「實際執行系統」的關鍵節點。

### 計畫上線
- [[../02_Diet/Plans/Current_Diet|Current Diet]] 從 `draft` → `active`：Cut 期 16 週，2200 kcal / 175g P / 218g C / 70g F。
- [[../01_Workout/Plans/Current_Cycle|Current Cycle]] 從 `draft` → `active`：4 練上下分化 + 2× Zone 2 cardio + Tier A/B/C 退化版。

### 為什麼這個版本

整理出計畫前的對話脈絡（從近到遠）：
1. 使用者描述「課表負擔過重」 → 啟動 [[../01_Workout/Principles/Adaptive_Execution|Adaptive Execution]] 觀念。
2. 使用者描述「心肺差導致高 reps 變垃圾容量」 → 影響 isolation 設計（機械 + superset + 拉長休息）。
3. 使用者辯論「重量 vs reps」 → 啟動 [[../01_Workout/Principles/Progress_Indicators_by_Tier|Progress Indicators by Tier]]。
4. 使用者問「想用高 volume 保肌」 → coach 反駁：保肌不需要高 volume，蛋白質 + 維持強度才是主力。
5. 使用者提供身體數據 82.3kg / 24.3% BF → 確認方向 = cut。
6. 使用者提供心肺數據（跑 6km/h 5-7 分鐘喘）+ 訓練舒適 rep 6-8 + 一週 4-6 次彈性 → 落地成具體 plan。

### 個人化決策（記錄在 plan 內，重點摘要）
1. **4 練不 5 練**：cut 期恢復力被赤字壓低。
2. **上下分化不 PPL**：每肌群 frequency 2x/週，cut 期保肌效率最高。
3. **Isolation 嚴守 12-15 reps**（尊重 STA 設計）但用機械 + antagonist superset + 90 秒休息抵銷心肺差。
4. **Cardio 不選跑步**：6 km/h 對 Edward 是 Zone 3-4，會干擾恢復。
5. **Volume 偏 MEV 下緣**：cut 期保肌策略，不追增肌。
6. **熱量赤字保守 −15%**：保訓練表現與心情。第 14 天實測 TDEE 校準。

### Wiki 結構觀察
- **這次首次完整串起所有層**：Body Log（基準資料） → Principles（觀念依據） → Plans（執行版本）。Wiki 設計的「四層架構」被驗證有效。
- **Plan 內所有設計決策都帶 wikilink 到對應 Principle** — 半年後若有人（包括未來的 Edward）問「為什麼當初這樣設計」，可以一路追溯。

### 待後續處理
- [ ] **第 7 天（2026-05-06）跑下一筆 [[../02_Diet/Logs/_Log_Index|Body Log]]**：看體重均值是否 −0.5 kg，校驗熱量設定。
- [ ] **第 14 天（2026-05-13）實測 TDEE**：對比體重變化反推真實 TDEE，更新 [[../02_Diet/Plans/Current_Diet|Current Diet]] 熱量。
- [ ] **第 8 週（2026-06-24）強制 diet break 1 週**：熱量回 2660 + 訓練減載。
- [ ] 觀察 Tier B / C 實際使用率，4 週後評估是否要調整退化版設計。
- [ ] 累積 4 筆 Body Log 後 [[../02_Diet/Logs/_Log_Index|Diet Log Index]] 加趨勢圖。

### 觀察點：fitness-wiki Skill 的下一個自然觸發

下次 Edward 觸發 fitness-wiki Skill 最可能是這幾個情境：
- 新增本週 Body Log（走 [[../02_Diet/Logs/_Log_Index|Diet Log Index]] 流程）
- 第 8 週切 diet break（走「切換週期」流程，把 Current 改 archived 建新 cycle）
- 連續 2 週體重沒朝目標走 → 觸發「反思 / Deload 評估」
- 某週生活干擾 → 主動詢問如何降到 Tier B/C

**這個 Skill 的真實價值要等實際 4-6 週後才看得出來**。

---

## v1.2 — 2026-04-29｜首筆身體數據 + Body Log 結構

### 結構新增
- 新 type：**`body-log`**（與 daily `diet-log` 平行，但頻率不同）。Body log 紀錄體重 / 體脂 / 肌肉量等慢頻率指標，建議每 7 天一次。
- 新模板 [[../99_Templates/BodyLog_Template|BodyLog_Template]]：含 frontmatter（weight_kg / body_fat_pct / muscle_kg / lbm_kg / fat_mass_kg）+ 客觀數據區 + 衍生數據區 + 與上次比較區。
- [[../02_Diet/Logs/_Log_Index|Diet Log Index]] 加入 Body Log 區塊與 Dataview 查詢。

### 數據紀錄
- **首筆基準點**：[[../02_Diet/Logs/Body_2026-04-29|Body_2026-04-29]]
  - 體重 82.3 kg / 體脂 24.3% / 肌肉 34.9 kg
  - 衍生：LBM 62.3 kg / 脂肪質量 20.0 kg / BMR ~1716 kcal / TDEE 中度活動 ~2660 kcal
  - 教練解讀：體脂偏高（可接受上緣），建議 cut 12-16 週降到 17-19%；蛋白質鎖 165-180 g/天，熱量赤字 −15%。

### 結構決策說明
- **為什麼把 body log 放在 02_Diet/ 而非獨立區塊？** 跟 self_game app 的 `DietData.bodyLogs` 對齊。如果以後 body log 累積到結構性需要獨立（例如要加圍度、心肺指標等其他 body composition 維度），再拆 `04_BodyComposition/`。先放 Diet Logs 是務實選擇。
- **為什麼首筆 Body Log 含「教練解讀」段，未來不含？** 首筆是基準點，需要詮釋給未來的自己看「當時為什麼選擇 cut」。後續 body logs 是**純客觀**紀錄，解讀寫到 [[../02_Diet/Plans/Current_Diet|Current_Diet]] 的迭代記錄裡（同 Workout Logs 與 Current_Cycle 的關係）。

### 待後續處理
- [ ] 等 Edward 確認 phase（cut / maintenance / recomp）後填寫 [[../02_Diet/Plans/Current_Diet|Current_Diet]] 的具體熱量 / macro 目標。
- [ ] 14 天後實測 TDEE（比對體重變化反推），更新 Body Log 的 TDEE 估值。
- [ ] 累積 4 筆以上 body log 後，[[../02_Diet/Logs/_Log_Index|Diet Log Index]] 加趨勢圖（用 Obsidian Charts plugin 或 Dataview chart）。

---

## v1.1 — 2026-04-29｜彈性執行 + 進步指標 + MED 飲食

### 觀念新增（3 篇 Principle）
- **[[../01_Workout/Principles/Adaptive_Execution|Adaptive Execution]]**：30-40 歲彈性執行框架。Three-Tier Day（A/B/C）+ 漏練決策樹 + 心肺差解法 + 降頻不降強度。
  - 為什麼：原本的 Principles 全部假設「使用者百分百執行」，缺乏「沒心力時的退路」。30-40 歲段最缺這個。
- **[[../01_Workout/Principles/Progress_Indicators_by_Tier|Progress Indicators by Tier]]**：澄清 strength 與 hypertrophy 是兩條軌道。Primary 看 e1RM、Secondary 看雙重進階、Isolation 看 RPE 下降。
  - 為什麼：使用者直覺認為「重量上升 = 進步」，這對 compound 對、對 isolation 會嚴重誤判。需要明確指引每個 tier 看什麼。
- **[[../02_Diet/Principles/Minimum_Effective_Dose|Minimum Effective Dose]]**：飲食最低標 5 條（蛋白質 1.6g/kg、走路 7000 步、不喝含糖飲料、三餐有蔬菜、睡 7 小時）。
  - 為什麼：原本的 [[../02_Diet/Principles/Energy_Balance|Energy Balance]] / [[../02_Diet/Principles/Macronutrients|Macronutrients]] 都假設「能算熱量」，但心力預算為零時要怎麼辦？

### 結構觀察
- **「最低有效執行」是個橫跨訓練 / 飲食的觀念家族**：訓練的 Tier C 對應飲食的 MED。未來若有第三個域（如「最低有效睡眠 / 恢復」），可以延續這個命名邏輯。
- 三篇新 Principle 都帶大量交叉連結到既有觀念 — Wiki 結構開始發揮 Graph View 的價值。

### 待後續處理
- [ ] [[../01_Workout/Plans/Current_Cycle|Current_Cycle]] 待填寫「Tier B 退化版」與「Tier C 生存版」（在計畫頁面內預先寫好兩個降階版本，遇到生活干擾直接切換）。
- [ ] 觀察 4-6 週後評估 Three-Tier 框架的實際使用率 — 哪一檔最常用？哪一檔有沒有被用過？
- [ ] [[../01_Workout/Principles/Progress_Indicators_by_Tier|Progress Indicators]] 第三個月底回顧：實際執行三個指標時，哪一個最有資訊量？

---

## v1.0 — 2026-04-29｜Wiki 初版骨架

### 結構決策
- 採 **Workout / Diet 雙主題 × 四層架構**（Principles / Components / Plans / Logs）。
  - 為什麼：把「不變的觀念」與「會迭代的計畫」分離，避免每次調計畫時把觀念也改髒。
- 編號前綴 `00_ / 01_ / 02_ / 03_ / 99_` → 在 Obsidian 檔案瀏覽器中強制排序。

### 工具決策
- **Wikilinks** + **YAML frontmatter** + **Dataview** 三件套。
  - Wikilinks 走 Graph View，看「概念之間的關係」。
  - frontmatter 走 Dataview，看「同類資料的列表 / 統計」。
  - Templater 統一新檔結構。

### 與 self_game app 的關係
- Wiki = 觀念依據（為什麼這樣做）。
- self_game app = 執行記錄（實際做了什麼，含 e1RM、phase 等結構化資料）。
- 兩者透過 [[../01_Workout/Principles/Progressive_Overload|Progressive Overload]] 等頁面內的「與 self_game STA 的對接」段落保持一致。

### 已知缺口（待後續填補）
- [ ] Exercises 庫只有 Bench_Press 範例，需要把常做動作補齊。
- [ ] Foods 庫完全空，待逐一輸入。
- [ ] Current_Cycle / Current_Diet 是模板狀態，需要 Edward 個人化填寫。
- [ ] 沒有「圍度 / 體脂率」追蹤頁面，後續可在 03_Iterations 加 Body_Measurements_Log。
- [ ] 沒有處理「受傷 / 復健」流程，未來可能需要新增 04_Injury 區塊。

---

## v2.0 — （未來）

> 留白。當你發現現有結構撐不住新觀念時，在這裡寫下「為什麼要重構」。

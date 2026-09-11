// ────────────────────────────────────────────────────────────────────────────
// Edward 的固定兩餐 —— 種子資料。
//
// 這份資料的用途只有一個：「一鍵載入我的固定兩餐食材」把這些食材建進食物庫
// （每 100g 巨量）並選入食譜。實際每樣要吃幾克，由 services/recipeSolver.ts
// 依當日目標（碳循環的訓練日 / 休息日）求解，不再固定倍率縮放。
// ────────────────────────────────────────────────────────────────────────────

export interface MealIngredient {
  name: string;
  grams: number;      // 基準克數（倍率 1.0 時）
  unit?: string;      // 顯示單位提示，如 "顆"、"塊"
  kcal100: number;    // 每 100g 熱量
  p100: number;       // 每 100g 蛋白質
  c100: number;       // 每 100g 碳水
  f100: number;       // 每 100g 脂肪
}

export interface FixedMeal {
  id: string;
  name: string;
  ingredients: MealIngredient[];
}


// ── 兩餐定義（基準克數 = 你目前的吃法） ──────────────────────────────────────
export const FIXED_MEALS: FixedMeal[] = [
  {
    id: 'meal-whey-mix',
    name: '乳清MIX',
    ingredients: [
      { name: '乳清蛋白粉', grams: 80,  kcal100: 390, p100: 78,   c100: 10,   f100: 6 },
      { name: '燕麥片',     grams: 40,  kcal100: 389, p100: 16.9, c100: 66,   f100: 6.9 },
      { name: '香蕉',       grams: 50,  kcal100: 89,  p100: 1.1,  c100: 22.8, f100: 0.3 },
      { name: '藍莓',       grams: 50,  kcal100: 57,  p100: 0.7,  c100: 14.5, f100: 0.3 },
      { name: '無糖花生醬', grams: 15,  kcal100: 588, p100: 25,   c100: 20,   f100: 50 },
      { name: '橄欖油',     grams: 10,  kcal100: 884, p100: 0,    c100: 0,    f100: 100 },
      { name: '無糖豆漿',   grams: 500, kcal100: 33,  p100: 3.3,  c100: 1.2,  f100: 1.8 },
    ],
  },
  {
    id: 'meal-chicken-stew',
    name: '雞胸肉燉菜',
    ingredients: [
      { name: '雞胸肉(生)',    grams: 290, kcal100: 120, p100: 22.5, c100: 0,    f100: 2.6 },
      { name: '雞蛋',          grams: 55,  unit: '顆', kcal100: 143, p100: 12.6, c100: 0.7, f100: 9.9 },
      { name: '水煮鮪魚罐頭',  grams: 50,  kcal100: 116, p100: 26,   c100: 0,    f100: 1 },
      { name: '蔬菜',          grams: 200, kcal100: 35,  p100: 2,    c100: 6,    f100: 0.3 },
      { name: '馬鈴薯',        grams: 200, kcal100: 77,  p100: 2,    c100: 17.5, f100: 0.1 },
      { name: '無糖花生醬',    grams: 15,  kcal100: 588, p100: 25,   c100: 20,   f100: 50 },
      { name: '咖哩塊',        grams: 40,  unit: '塊(~20g/塊)', kcal100: 470, p100: 6, c100: 45, f100: 28 },
    ],
  },
];

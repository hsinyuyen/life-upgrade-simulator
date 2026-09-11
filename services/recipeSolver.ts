import type { SavedFood } from '../types';
import { parseServingGrams } from './nutritionService';

// ────────────────────────────────────────────────────────────────────────────
// 食譜求解器 —— 從食物庫挑食材，解出各自克數，使全天巨量命中當日目標。
//
// 變數 x_i = 第 i 個食材的量（公克；無公克基準的食材則為「份」）。
// 目標：最小化四個巨量與目標的加權相對誤差平方和。
// ────────────────────────────────────────────────────────────────────────────

export interface MacroTuple { cal: number; p: number; c: number; f: number; }

export interface SolverItem {
  id: string;
  name: string;
  unit: 'g' | '份';
  /** 每 1 單位（1g 或 1 份）的巨量 */
  perUnit: MacroTuple;
  /** 錨點量：解不唯一時，偏好靠近這個量的解。鎖定時，這就是固定份量。 */
  base: number;
  /** 鎖定：固定在 `base` 不參與求解，由其餘食材去補足目標。 */
  locked?: boolean;
}

/** 這份食物的巨量是以幾公克為基準；無公克基準（"1 serving"）回傳 undefined。 */
const basisGrams = (f: SavedFood): number | undefined =>
  f.referenceGrams ?? parseServingGrams(f.servingSize);

/**
 * 把食物庫的一筆 SavedFood 轉成求解項目。
 * 有公克基準 → 以「每 1g」計、單位 g；否則以「每 1 份」計、單位 份。
 */
export function toSolverItem(food: SavedFood, base?: number, locked?: boolean): SolverItem {
  const g = basisGrams(food);
  if (g && g > 0) {
    return {
      id: food.id,
      name: food.name,
      unit: 'g',
      perUnit: { cal: food.calories / g, p: food.protein / g, c: food.carbs / g, f: food.fat / g },
      base: base && base > 0 ? base : g,
      locked,
    };
  }
  return {
    id: food.id,
    name: food.name,
    unit: '份',
    perUnit: { cal: food.calories, p: food.protein, c: food.carbs, f: food.fat },
    base: base && base > 0 ? base : 1,
    locked,
  };
}

export function totalsFor(items: SolverItem[], amounts: number[]): MacroTuple {
  return items.reduce<MacroTuple>((t, it, i) => {
    const x = amounts[i] || 0;
    return {
      cal: t.cal + it.perUnit.cal * x,
      p:   t.p   + it.perUnit.p   * x,
      c:   t.c   + it.perUnit.c   * x,
      f:   t.f   + it.perUnit.f   * x,
    };
  }, { cal: 0, p: 0, c: 0, f: 0 });
}

/** 各巨量權重：熱量最重（cut 的赤字最關鍵），蛋白質次之且為下限。 */
const W = { cal: 2.2, p: 1.8, c: 1.0, f: 0.8 };
/**
 * 脊回歸（ridge）係數。食材數 > 4 時解不唯一（有無限多組都能命中目標），
 * 這一項讓求解收斂到「最靠近錨點量」的那一組，避免每次算出天差地遠、
 * 或出現蔬菜 900g 這種雖然數學上正確卻不合理的解。刻意設很小，
 * 只用來消除歧義，不會綁住縮放自由度。
 */
const LAMBDA = 0.008;

function errorOf(tot: MacroTuple, target: MacroTuple, amounts: number[], items: SolverItem[]): number {
  const rel = (a: number, t: number, w: number, floor = false) => {
    if (t <= 0) return 0;
    let d = (a - t) / t;
    if (floor && d < 0) d *= 2;   // 蛋白質不足的懲罰加倍（多吃不扣分）
    return w * d * d;
  };
  let e =
    rel(tot.cal, target.cal, W.cal) +
    rel(tot.p,   target.p,   W.p, true) +
    rel(tot.c,   target.c,   W.c) +
    rel(tot.f,   target.f,   W.f);
  for (let i = 0; i < items.length; i++) {
    if (items[i].locked) continue;          // 鎖定項為常數，不參與正則化
    const b = items[i].base || 1;
    const d = ((amounts[i] || 0) - b) / b;
    e += LAMBDA * d * d;
  }
  return e;
}

/**
 * 座標下降法求解每個食材的量（非負）。
 * 標記 locked 的食材固定在 base 不動，只由其餘食材去逼近目標
 * ——「我今天就是要吃 300g 雞胸，其他自己算」。
 * 每輪固定其他食材、對單一食材做網格搜尋 + 局部精修；維護 running totals
 * 讓每次試值是 O(1)。無使用者層級的上下限（全部自由縮放），
 * 僅保留「不可為負」這個物理限制。
 */
export function solveAmounts(items: SolverItem[], target: MacroTuple): number[] {
  if (items.length === 0) return [];
  const amounts = items.map(it => it.base || 1);

  const evalAt = (i: number, x: number): number => {
    const trial = amounts.slice();
    trial[i] = x;
    return errorOf(totalsFor(items, trial), target, trial, items);
  };

  const freeCount = items.filter(it => !it.locked).length;
  if (freeCount === 0) return amounts;      // 全部鎖定：直接用使用者輸入的份量

  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].locked) continue;        // 固定份量，不調整
      const hi = Math.max((items[i].base || 1) * 5, 50);
      let best = amounts[i];
      let bestErr = evalAt(i, best);

      // 粗網格
      const steps = 120;
      for (let s = 0; s <= steps; s++) {
        const x = (hi * s) / steps;
        const e = evalAt(i, x);
        if (e < bestErr) { bestErr = e; best = x; }
      }
      // 局部精修
      let span = hi / steps;
      for (let r = 0; r < 3; r++) {
        for (let s = -8; s <= 8; s++) {
          const x = Math.max(0, best + (span * s) / 8);
          const e = evalAt(i, x);
          if (e < bestErr) { bestErr = e; best = x; }
        }
        span /= 6;
      }
      if (Math.abs(best - amounts[i]) > 1e-3) moved = true;
      amounts[i] = best;
    }
    if (!moved) break;
  }
  return amounts;
}

/** 顯示用四捨五入：公克取整數，份取一位小數。 */
export const roundAmount = (x: number, unit: 'g' | '份'): number =>
  unit === 'g' ? Math.round(x) : Math.round(x * 10) / 10;

export interface SolvedRecipe {
  items: SolverItem[];
  amounts: number[];
  total: MacroTuple;
  target: MacroTuple;
}

export function solveRecipe(items: SolverItem[], target: MacroTuple): SolvedRecipe {
  const raw = solveAmounts(items, target);
  // 用顯示值回算總量，讓畫面上的數字與合計一致（避免「照著秤卻對不上」）。
  const amounts = raw.map((x, i) => roundAmount(x, items[i].unit));
  return { items, amounts, total: totalsFor(items, amounts), target };
}

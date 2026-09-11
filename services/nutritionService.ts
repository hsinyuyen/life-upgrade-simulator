
import { FoodEntry } from '../types';
import { geminiService } from './geminiService';

// Open Food Facts API - free, no key needed (barcode + search)
const OFF_API = 'https://world.openfoodfacts.org/api/v2';

export interface BarcodeResult {
  found: boolean;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servingSize: string;
  /** Base amount in grams the macros above refer to (OFF always gives per-100g). */
  referenceGrams: number;
  /** Grams of one declared serving on the package, if the product states it. */
  servingGrams?: number;
  barcode: string;
}

const notFound = (barcode: string): BarcodeResult => ({
  found: false, name: '', calories: 0, protein: 0, carbs: 0, fat: 0,
  servingSize: '100g', referenceGrams: 100, barcode,
});

/** Pull a gram amount out of a free-form serving size string ("30 g", "1 cup (240g)"). */
export const parseServingGrams = (s?: string): number | undefined => {
  if (!s) return undefined;
  const m = String(s).match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gram|grams|克|公克|ml|mL|毫升)\b/i);
  if (!m) return undefined;
  const g = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(g) && g > 0 ? g : undefined;
};

/** Per reference amount (referenceGrams). Used for scaling in adjust-grams popup. */
export interface SearchFoodResult {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servingSize: string;
  /** Base amount in grams for the above macros (e.g. 100 = per 100g). */
  referenceGrams: number;
}

class NutritionService {

  /**
   * Look up food by barcode. Tries Open Food Facts across the plausible encodings
   * of the scanned digits, and if the product exists but carries no usable
   * nutrition table, falls back to an AI lookup by product name.
   */
  async lookupBarcode(barcode: string): Promise<BarcodeResult> {
    const code = String(barcode).replace(/\D/g, '');
    if (!code) return notFound(barcode);

    // Scanners report UPC-A as 12 digits while OFF stores the EAN-13 form
    // (same code with a leading zero) — and vice versa. Try both, plus the
    // EAN-8 zero-padded form. First hit wins.
    const candidates = [code];
    if (code.length === 12) candidates.push('0' + code);
    if (code.length === 13 && code.startsWith('0')) candidates.push(code.slice(1));
    if (code.length === 8) candidates.push(code.padStart(13, '0'));

    let namedProduct: any = null;
    for (const c of candidates) {
      const p = await this.fetchOFFProduct(c);
      if (!p) continue;
      const result = this.buildBarcodeResult(p, code);
      if (result) return result;
      // Product exists but has no nutrition data — remember it for the AI fallback.
      if (!namedProduct) namedProduct = p;
    }

    // Nothing usable from OFF. If we at least know what the product is, ask the AI.
    const name = namedProduct
      ? (namedProduct.product_name_zh || namedProduct.product_name || namedProduct.generic_name || '')
      : '';
    if (name) {
      try {
        const [best] = await this.searchFood(
          [namedProduct.brands?.split(',')[0]?.trim(), name].filter(Boolean).join(' ')
        );
        if (best) {
          return {
            found: true,
            name: best.name,
            calories: best.calories,
            protein: best.protein,
            carbs: best.carbs,
            fat: best.fat,
            servingSize: '100g',
            referenceGrams: best.referenceGrams || 100,
            servingGrams: parseServingGrams(namedProduct.serving_size),
            barcode: code,
          };
        }
      } catch (e) {
        console.error('AI fallback for barcode failed:', e);
      }
    }

    return notFound(code);
  }

  /** Fetch a single OFF product record, or null if missing / request failed. */
  private async fetchOFFProduct(code: string): Promise<any | null> {
    try {
      const fields = 'product_name,product_name_zh,generic_name,brands,nutriments,serving_size,quantity';
      const response = await fetch(`${OFF_API}/product/${code}?fields=${fields}`);
      if (!response.ok) return null;
      const data = await response.json();
      if (data.status !== 1 || !data.product) return null;
      return data.product;
    } catch (e) {
      console.error(`OFF lookup failed for ${code}:`, e);
      return null;
    }
  }

  /** Map an OFF product to a BarcodeResult, or null if it has no usable calories. */
  private buildBarcodeResult(p: any, barcode: string): BarcodeResult | null {
    const n = p.nutriments || {};
    // OFF stores kcal in energy-kcal_100g, but plenty of EU products only carry
    // kJ (energy_100g / energy-kj_100g). Reading only the first field is why
    // many scans came back as "0 kcal" or got treated as unusable.
    const kcal =
      n['energy-kcal_100g'] ??
      (n['energy-kj_100g'] != null ? n['energy-kj_100g'] / 4.184 : undefined) ??
      (n.energy_100g != null ? n.energy_100g / 4.184 : undefined);
    if (kcal == null || !Number.isFinite(kcal)) return null;

    const brand = p.brands?.split(',')[0]?.trim();
    const base = p.product_name_zh || p.product_name || p.generic_name || 'Unknown Product';
    return {
      found: true,
      name: brand && !base.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${base}` : base,
      calories: Math.round(kcal),
      protein: Math.round((n.proteins_100g || 0) * 10) / 10,
      carbs: Math.round((n.carbohydrates_100g || 0) * 10) / 10,
      fat: Math.round((n.fat_100g || 0) * 10) / 10,
      // The macros above are per 100g — the package's own serving size goes in
      // servingGrams, never in servingSize, or the two get conflated later.
      servingSize: '100g',
      referenceGrams: 100,
      servingGrams: parseServingGrams(p.serving_size),
      barcode,
    };
  }

  // Search food using Gemini AI for better accuracy and "MyFitnessPal-like" experience
  async searchFood(query: string): Promise<SearchFoodResult[]> {
    try {
      const prompt = `You are a high-accuracy nutrition database (similar to MyFitnessPal). 
      The user is searching for: "${query}"
      
      Return up to 8 matching food items with their nutritional information PER 100g.
      If a food is typically measured in units, still provide the data per 100g.
      
      Return a JSON array of objects with this structure:
      [{ "name": "Food Name", "calories": 123, "protein": 10.5, "carbs": 20.1, "fat": 5.2, "servingSize": "100g", "referenceGrams": 100 }]
      
      Be extremely accurate with real nutritional data. Include common variations (e.g., "Cooked", "Raw", "Brand Name" if applicable).`;

      const response = await (geminiService as any).getAI().models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: { parts: [{ text: prompt }] },
        config: {
          responseMimeType: 'application/json',
        }
      });

      const results = JSON.parse(response.text || '[]');
      return Array.isArray(results) ? results : [];
    } catch (e) {
      console.error('Food search failed:', e);
      // Fallback to Open Food Facts if Gemini fails
      return this.searchFoodOFF(query);
    }
  }

  async analyzeFoodImage(imageBase64: string, foodName?: string, source: 'restaurant' | 'homemade' = 'homemade'): Promise<SearchFoodResult | null> {
    return geminiService.analyzeFoodImage(imageBase64, foodName, source);
  }

  // Fallback search using Open Food Facts
  private async searchFoodOFF(query: string): Promise<SearchFoodResult[]> {
    try {
      const params = new URLSearchParams({
        search_terms: query.trim(),
        page_size: '10',
        fields: 'product_name,nutriments',
        json: '1',
      });
      const response = await fetch(`${OFF_API}/search?${params}`);
      const data = await response.json();
      const products = data.products || [];
      return products
        .filter((p: any) => p.product_name && (p.nutriments?.['energy-kcal_100g'] != null || p.nutriments?.energy_100g != null))
        .slice(0, 8)
        .map((p: any) => {
          const n = p.nutriments || {};
          const kcal = n['energy-kcal_100g'] ?? (n.energy_100g != null ? Math.round(n.energy_100g / 4.184) : 0);
          return {
            name: p.product_name,
            calories: Math.round(kcal * 10) / 10,
            protein: Math.round((n.proteins_100g ?? 0) * 10) / 10,
            carbs: Math.round((n.carbohydrates_100g ?? 0) * 10) / 10,
            fat: Math.round((n.fat_100g ?? 0) * 10) / 10,
            servingSize: '100g',
            referenceGrams: 100,
          } as SearchFoodResult;
        });
    } catch (e) {
      console.error('OFF search fallback failed:', e);
      return [];
    }
  }
}

export const nutritionService = new NutritionService();

/** Food lookup: Open Food Facts for barcodes, Gemini (with OFF fallback) for text search and photos. */
import { callGeminiJson } from './geminiClient';

export interface FoodCandidate {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Grams the macros above refer to (OFF and our Gemini prompt both use 100). */
  basisAmount: number;
  barcode?: string;
  /** Grams of one declared serving on the package, when known. */
  servingGrams?: number;
}

export interface FoodLookupDeps {
  fetchImpl: typeof fetch;
  geminiApiKey?: string;
  geminiModel?: string;
}

const OFF_API = 'https://world.openfoodfacts.org/api/v2';
const OFF_SEARCH = 'https://world.openfoodfacts.org/cgi/search.pl';
const OFF_SEARCH_V3 = 'https://search.openfoodfacts.org/search';

type OffSearchHit = Omit<OffProduct, 'brands'> & { brands?: string | string[] };
// Same model the legacy app used for food search (known to work with the existing key).
const DEFAULT_MODEL = 'gemini-3-flash-preview';

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** fetch that gives up after `ms` (a stalled mobile connection would otherwise spin forever). */
export function createTimeoutFetch(ms: number, base: typeof fetch = (input, init) => fetch(input, init)): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await base(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`連線逾時（${Math.round(ms / 1000)} 秒）`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}

export function parseServingGrams(text?: string): number | undefined {
  if (!text) return undefined;
  const match = String(text).match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gram|grams|克|公克|ml|mL|毫升)\b/i);
  if (!match) return undefined;
  const grams = parseFloat(match[1].replace(',', '.'));
  return Number.isFinite(grams) && grams > 0 ? grams : undefined;
}

/** Scanners report UPC-A as 12 digits while OFF stores the EAN-13 form (and vice versa); try plausible variants. */
export function barcodeCandidates(raw: string): string[] {
  const code = String(raw).replace(/\D/g, '');
  if (!code) return [];
  const variants = [code];
  if (code.length === 12) variants.push(`0${code}`);
  if (code.length === 13 && code.startsWith('0')) variants.push(code.slice(1));
  if (code.length === 8) variants.push(code.padStart(13, '0'));
  return variants;
}

interface OffProduct {
  product_name?: string;
  product_name_zh?: string;
  generic_name?: string;
  brands?: string;
  serving_size?: string;
  nutriments?: Record<string, number | undefined>;
}

/** Map an OFF product (macros per 100g) to a candidate, or null if it carries no usable calories. */
export function candidateFromOff(product: OffProduct, barcode?: string): FoodCandidate | null {
  const n = product.nutriments ?? {};
  // Many EU products only carry kJ.
  const kcal = n['energy-kcal_100g']
    ?? (n['energy-kj_100g'] != null ? n['energy-kj_100g'] / 4.184 : undefined)
    ?? (n.energy_100g != null ? n.energy_100g / 4.184 : undefined);
  if (kcal == null || !Number.isFinite(kcal)) return null;

  const brand = product.brands?.split(',')[0]?.trim();
  const base = product.product_name_zh || product.product_name || product.generic_name || '未命名商品';
  return {
    name: brand && !base.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${base}` : base,
    calories: Math.round(kcal),
    protein: round1(n.proteins_100g ?? 0),
    carbs: round1(n.carbohydrates_100g ?? 0),
    fat: round1(n.fat_100g ?? 0),
    basisAmount: 100,
    barcode,
    servingGrams: parseServingGrams(product.serving_size),
  };
}

export function createFoodLookup(deps: FoodLookupDeps) {
  async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
    const response = await deps.fetchImpl(url, init);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  const callGemini = (parts: unknown[]) => callGeminiJson(
    { fetchImpl: deps.fetchImpl, apiKey: deps.geminiApiKey, model: deps.geminiModel ?? DEFAULT_MODEL },
    parts,
  );

  async function lookupBarcode(raw: string): Promise<FoodCandidate | null> {
    const fields = 'product_name,product_name_zh,generic_name,brands,nutriments,serving_size';
    for (const code of barcodeCandidates(raw)) {
      const data = (await fetchJson(`${OFF_API}/product/${code}?fields=${fields}`)) as { status?: number; product?: OffProduct };
      if (data.status !== 1 || !data.product) continue;
      const candidate = candidateFromOff(data.product, code);
      if (candidate) return candidate;
    }
    return null;
  }

  const OFF_FIELDS = 'product_name,product_name_zh,generic_name,brands,nutriments,serving_size';

  /** New dedicated search service (fast, stable). */
  async function fetchOffHits(query: string): Promise<OffProduct[]> {
    const params = new URLSearchParams({ q: query, page_size: '15', fields: OFF_FIELDS });
    const data = (await fetchJson(`${OFF_SEARCH_V3}?${params}`)) as { hits?: OffSearchHit[] };
    return (data.hits ?? []).map(hit => ({ ...hit, brands: Array.isArray(hit.brands) ? hit.brands.join(',') : hit.brands }));
  }

  /** Legacy CGI search; frequently answers 503 under load, so it is only the backup. */
  async function fetchOffLegacy(query: string): Promise<OffProduct[]> {
    const params = new URLSearchParams({ search_terms: query, page_size: '15', fields: OFF_FIELDS, json: '1', action: 'process' });
    const data = (await fetchJson(`${OFF_SEARCH}?${params}`)) as { products?: OffProduct[] };
    return data.products ?? [];
  }

  /** Try each Open Food Facts source in turn; throw only if every one of them failed (no results is not a failure). */
  async function searchOff(text: string): Promise<FoodCandidate[]> {
    const query = text.trim();
    let lastError: unknown;
    let anySucceeded = false;
    for (const fetchHits of [fetchOffHits, fetchOffLegacy]) {
      try {
        const candidates = (await fetchHits(query))
          .map(p => candidateFromOff(p))
          .filter((c): c is FoodCandidate => c !== null)
          .slice(0, 8);
        anySucceeded = true;
        if (candidates.length > 0) return candidates;
      } catch (error) {
        lastError = error;
        console.warn('Open Food Facts search source failed', error);
      }
    }
    if (!anySucceeded) throw lastError;
    return [];
  }

  /** Estimate the whole portion in a photo. `imageBase64` may be a data URL or bare base64. */
  async function analyzePhoto(imageBase64: string, mimeType = 'image/jpeg', hint?: string): Promise<FoodCandidate> {
    const prompt = `Analyze this food photo.${hint ? ` The user says it is: "${hint}".` : ''}
Estimate the nutrition of the ENTIRE portion shown (sum all items). Restaurant food is usually higher in calories/fat than homemade.
Return JSON: {"name":"specific food name (Traditional Chinese)","calories":123,"protein":10.5,"carbs":20.1,"fat":5.2,"portionGrams":250}
calories/protein/carbs/fat are for the whole portion; portionGrams is its estimated weight in grams.`;
    const data = await callGemini([
      { inlineData: { data: imageBase64.replace(/^data:[^,]*,/, ''), mimeType } },
      { text: prompt },
    ]);
    const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    const calories = Number(r?.calories);
    if (!r || typeof r.name !== 'string' || !Number.isFinite(calories)) {
      throw new Error('AI 回傳的格式無法辨識，請換張照片再試');
    }
    return {
      name: r.name,
      calories: Math.round(calories),
      protein: round1(Number(r.protein) || 0),
      carbs: round1(Number(r.carbs) || 0),
      fat: round1(Number(r.fat) || 0),
      // Macros describe the whole portion, so the portion's weight is the basis.
      basisAmount: Math.max(1, Math.round(Number(r.portionGrams) || 100)),
    };
  }

  async function searchGemini(text: string): Promise<FoodCandidate[]> {
    const prompt = `You are an accurate nutrition database. The user searches for: "${text}".
Return up to 8 matching foods as a JSON array, nutrition PER 100g:
[{"name":"...","calories":123,"protein":10.5,"carbs":20.1,"fat":5.2}]
Use real values; include common variants (cooked/raw/brand).`;
    const parsed = await callGemini([{ text: prompt }]);
    if (!Array.isArray(parsed)) throw new Error('Gemini 回傳格式不是陣列');
    return parsed
      .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null && typeof (r as { name?: unknown }).name === 'string')
      .map(r => ({
        name: String(r.name),
        calories: Math.round(Number(r.calories) || 0),
        protein: round1(Number(r.protein) || 0),
        carbs: round1(Number(r.carbs) || 0),
        fat: round1(Number(r.fat) || 0),
        basisAmount: 100,
      }));
  }

  /** Gemini first (better for Chinese / restaurant foods); Open Food Facts if it is unavailable or empty. */
  async function searchFood(text: string): Promise<FoodCandidate[]> {
    if (!text.trim()) return [];
    let geminiError: unknown;
    if (deps.geminiApiKey) {
      try {
        const results = await searchGemini(text);
        if (results.length > 0) return results;
      } catch (error) {
        geminiError = error;
        console.warn('Gemini search failed, falling back to Open Food Facts', error);
      }
    }
    try {
      return await searchOff(text);
    } catch (offError) {
      const offMessage = offError instanceof Error ? offError.message : String(offError);
      if (!geminiError) throw offError;
      const geminiMessage = geminiError instanceof Error ? geminiError.message : String(geminiError);
      throw new Error(`${geminiMessage}；備援資料庫也失敗（${offMessage}）`);
    }
  }

  return { lookupBarcode, searchFood, analyzePhoto };
}

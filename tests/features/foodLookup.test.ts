import { describe, expect, it, vi } from 'vitest';
import { createFoodLookup } from '../../src/services/foodLookup';
import { describeGeminiFailure } from '../../src/services/geminiClient';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const offHit = { product_name: 'Oat Drink', brands: ['Acme'], nutriments: { 'energy-kcal_100g': 45, proteins_100g: 1, carbohydrates_100g: 7, fat_100g: 1.5 } };

function route(handlers: Record<string, () => Response>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const key = Object.keys(handlers).find(k => url.includes(k));
    if (!key) throw new Error(`unexpected url ${url}`);
    return handlers[key]();
  }) as typeof fetch;
}

describe('searchFood fallback', () => {
  it('falls back to Open Food Facts when Gemini is out of credit', async () => {
    const lookup = createFoodLookup({
      geminiApiKey: 'k',
      fetchImpl: route({
        'generativelanguage': () => json({ error: 'depleted' }, 402),
        'search.openfoodfacts.org': () => json({ hits: [offHit] }),
      }),
    });
    const results = await lookup.searchFood('oat');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ name: 'Acme Oat Drink', calories: 45, basisAmount: 100 });
  });

  it('uses the legacy OFF endpoint when the new search service fails', async () => {
    const lookup = createFoodLookup({
      fetchImpl: route({
        'search.openfoodfacts.org': () => json({}, 503),
        'cgi/search.pl': () => json({ products: [{ ...offHit, brands: 'Acme' }] }),
      }),
    });
    expect(await lookup.searchFood('oat')).toHaveLength(1);
  });

  it('reports both causes when every source fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const lookup = createFoodLookup({
      geminiApiKey: 'k',
      fetchImpl: route({
        'generativelanguage': () => json({}, 402),
        'search.openfoodfacts.org': () => json({}, 503),
        'cgi/search.pl': () => json({}, 503),
      }),
    });
    await expect(lookup.searchFood('oat')).rejects.toThrow(/額度已用完.*備援資料庫也失敗/);
    warn.mockRestore();
  });

  it('returns an empty list (not an error) when sources answer with no matches', async () => {
    const lookup = createFoodLookup({
      fetchImpl: route({
        'search.openfoodfacts.org': () => json({ hits: [] }),
        'cgi/search.pl': () => json({ products: [] }),
      }),
    });
    expect(await lookup.searchFood('zzzz')).toEqual([]);
  });
});

describe('analyzePhoto', () => {
  const geminiReply = (payload: unknown) => json({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] });

  it('maps the whole-portion estimate and strips the data-URL prefix', async () => {
    const seen: string[] = [];
    const lookup = createFoodLookup({
      geminiApiKey: 'k',
      fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) => {
        seen.push(String(init?.body));
        return geminiReply({ name: '滷肉飯', calories: 620.4, protein: 21, carbs: 80, fat: 22, portionGrams: 350 });
      }) as typeof fetch,
    });
    const result = await lookup.analyzePhoto('data:image/jpeg;base64,AAAA');
    expect(result).toEqual({ name: '滷肉飯', calories: 620, protein: 21, carbs: 80, fat: 22, basisAmount: 350 });
    expect(seen[0]).toContain('"data":"AAAA"');
  });

  it('rejects when there is no API key', async () => {
    const lookup = createFoodLookup({ fetchImpl: route({}) });
    await expect(lookup.analyzePhoto('AAAA')).rejects.toThrow(/API 金鑰/);
  });

  it('rejects an unusable AI answer', async () => {
    const lookup = createFoodLookup({ geminiApiKey: 'k', fetchImpl: route({ 'generativelanguage': () => geminiReply({ hello: 1 }) }) });
    await expect(lookup.analyzePhoto('AAAA')).rejects.toThrow(/格式無法辨識/);
  });
});

describe('describeGeminiFailure', () => {
  it('explains quota and key problems', () => {
    expect(describeGeminiFailure(402)).toContain('額度');
    expect(describeGeminiFailure(403)).toContain('金鑰');
    expect(describeGeminiFailure(500)).toContain('暫時無法使用');
  });
});

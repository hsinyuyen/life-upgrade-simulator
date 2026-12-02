import { useState } from 'react';
import type { FoodCandidate } from '../../services/foodLookup';
import { Button, EmptyState, TextField } from '../../ui/controls';
import { BarcodeScanner } from './BarcodeScanner';
import { fileToJpegDataUrl } from './imageResize';

export interface FoodLookupApi {
  searchFood: (text: string) => Promise<FoodCandidate[]>;
  lookupBarcode: (code: string) => Promise<FoodCandidate | null>;
  analyzePhoto: (imageDataUrl: string, mimeType?: string, hint?: string) => Promise<FoodCandidate>;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function SearchPane({ lookup, onPick }: { lookup: FoodLookupApi; onPick: (food: FoodCandidate) => void }) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<FoodCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setResults(await lookup.searchFood(text));
    } catch (err) {
      setResults(null);
      setError(`搜尋失敗（可能沒有網路）：${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <TextField label="搜尋食物" value={text} onChange={setText} placeholder="例：雞胸肉、燕麥、拿鐵" />
        <Button variant="primary" onClick={search} disabled={busy || !text.trim()}>{busy ? '…' : '搜尋'}</Button>
      </div>
      {error && <p role="alert" className="text-sm text-[var(--bad)]">{error}</p>}
      {results && results.length === 0 && <EmptyState>找不到結果，換個關鍵字或手動輸入</EmptyState>}
      <ul className="divide-y divide-[var(--line)]">
        {results?.map((food, index) => (
          <li key={`${food.name}-${index}`}>
            <button type="button" className="w-full py-3 text-left" onClick={() => onPick(food)}>
              <span className="block">{food.name}</span>
              <span className="text-xs text-[var(--muted)]">
                每 {food.basisAmount}g：{food.calories} kcal · P{food.protein} C{food.carbs} F{food.fat}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PhotoPane({ lookup, onPick }: { lookup: FoodLookupApi; onPick: (food: FoodCandidate) => void }) {
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyze = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToJpegDataUrl(file);
      onPick(await lookup.analyzePhoto(dataUrl, 'image/jpeg', hint.trim() || undefined));
    } catch (err) {
      setError(`分析失敗：${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <TextField label="補充說明（選填）" value={hint} onChange={setHint} placeholder="例：滷肉飯、半碗" />
      <label className="block">
        <span className="mb-1 block text-sm">{busy ? 'AI 分析中…' : '拍照或選擇照片'}</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={busy}
          className="block w-full text-sm"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void analyze(file);
          }}
        />
      </label>
      <p className="text-xs text-[var(--muted)]">AI 估算整份的熱量與營養素，僅供參考，下一步可調整份量。</p>
      {error && <p role="alert" className="text-sm text-[var(--bad)]">{error}</p>}
    </div>
  );
}

export function ScanPane({ lookup, onPick, onManual }: {
  lookup: FoodLookupApi;
  onPick: (food: FoodCandidate) => void;
  onManual: (barcode: string) => void;
}) {
  const [status, setStatus] = useState<'scanning' | 'looking' | 'failed'>('scanning');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [scanKey, setScanKey] = useState(0);

  const handle = async (detected: string) => {
    setCode(detected);
    setStatus('looking');
    try {
      const found = await lookup.lookupBarcode(detected);
      if (found) {
        onPick(found);
        return;
      }
      setMessage(`資料庫沒有這個條碼（${detected}）`);
    } catch (err) {
      setMessage(`查詢失敗（可能沒有網路）：${errorText(err)}`);
    }
    setStatus('failed');
  };

  if (status === 'scanning') return <BarcodeScanner key={scanKey} onDetected={detected => { void handle(detected); }} />;
  if (status === 'looking') return <EmptyState>查詢 {code} …</EmptyState>;
  return (
    <div className="space-y-3">
      <p role="alert" className="text-sm text-[var(--warn)]">{message}</p>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => { setStatus('scanning'); setScanKey(k => k + 1); }}>重新掃描</Button>
        <Button variant="primary" className="flex-1" onClick={() => onManual(code)}>手動輸入並綁定此條碼</Button>
      </div>
    </div>
  );
}

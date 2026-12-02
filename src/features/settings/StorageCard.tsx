import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Card, SectionTitle } from '../../ui/controls';

interface StorageCardProps {
  loadCounts: () => Promise<Record<string, number>>;
  requestPersistence: () => Promise<boolean>;
}

export function StorageCard({ loadCounts, requestPersistence }: StorageCardProps) {
  const counts = useLiveQuery(loadCounts, [], null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    requestPersistence().then(setPersisted, () => setPersisted(false));
  }, [requestPersistence]);

  return (
    <Card>
      <SectionTitle>手機上的資料</SectionTitle>
      {counts ? (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {Object.entries(counts).map(([label, n]) => (
            <li key={label} className="flex justify-between"><span className="text-[var(--muted)]">{label}</span><span>{n}</span></li>
          ))}
        </ul>
      ) : <p className="text-sm text-[var(--muted)]">讀取中…</p>}
      <p className="mt-3 text-xs text-[var(--muted)]">
        {persisted === null && '檢查儲存保護…'}
        {persisted === true && '✓ 已啟用永久儲存，系統不會在空間不足時自動清掉資料。'}
        {persisted === false && '⚠ 瀏覽器沒有授予永久儲存。建議連接雲端備份，並安裝成 App 使用。'}
      </p>
    </Card>
  );
}

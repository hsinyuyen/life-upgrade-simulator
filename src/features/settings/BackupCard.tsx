import { useRef, useState } from 'react';
import { Button, Card, SectionTitle } from '../../ui/controls';
import type { ActionOutcome, BackupActions } from './backupActions';

type FileAction = (file: File) => Promise<ActionOutcome>;

export function BackupCard({ actions }: { actions: BackupActions }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef<FileAction | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);

  const show = async (work: Promise<ActionOutcome>) => {
    const result = await work;
    if (result) setOutcome(result);
  };

  const pickFile = (action: FileAction) => {
    pending.current = action;
    fileInput.current?.click();
  };

  return (
    <Card>
      <SectionTitle>備份與匯入</SectionTitle>
      <p className="mb-3 text-xs text-[var(--muted)]">
        匯入只會合併、不會刪除任何現有紀錄；同一筆紀錄以較新的為準，重複匯入也不會產生重複資料。
      </p>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => { void show(actions.exportNow()); }}>匯出備份</Button>
        <Button className="flex-1" onClick={() => pickFile(actions.importFile)}>匯入備份</Button>
      </div>
      <Button className="mt-2 w-full" onClick={() => pickFile(actions.importLegacyFile)}>匯入舊版資料（從舊 App 匯出的檔）</Button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={event => {
          const file = event.target.files?.[0];
          const action = pending.current;
          event.target.value = '';
          if (file && action) void show(action(file));
        }}
      />
      {outcome && (
        <p role="status" className={`mt-3 text-sm ${outcome.tone === 'ok' ? 'text-[var(--good)]' : 'text-[var(--bad)]'}`}>
          {outcome.text}
        </p>
      )}
    </Card>
  );
}

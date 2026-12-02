import { useState, useSyncExternalStore } from 'react';
import { cloud } from '../../db/firebaseConfig';
import { syncStatusStore } from '../../db/events';
import { Button, Card, SectionTitle, TextField } from '../../ui/controls';
import { describeSync } from '../../ui/Status';

const AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential': '帳號或密碼錯誤',
  'auth/wrong-password': '帳號或密碼錯誤',
  'auth/user-not-found': '找不到這個帳號',
  'auth/invalid-email': 'Email 格式不正確',
  'auth/too-many-requests': '嘗試次數過多，請稍後再試',
  'auth/network-request-failed': '網路連線失敗',
};

export function describeAuthError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  return AUTH_ERRORS[code] ?? (error instanceof Error ? error.message : String(error));
}

export function CloudCard() {
  const status = useSyncExternalStore(syncStatusStore.subscribe, syncStatusStore.get);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = status.state !== 'disabled';
  const { text } = describeSync(status);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await cloud.signIn(email.trim(), password);
      setPassword('');
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('中斷雲端連接？手機上的資料不會被刪除，只是不再同步。')) return;
    try {
      await cloud.signOut();
    } catch (err) {
      setError(describeAuthError(err));
    }
  };

  return (
    <Card>
      <SectionTitle>雲端備份與同步</SectionTitle>
      <p className="text-sm">{text}</p>
      {status.message && (
        <p className={`mt-1 break-words text-xs ${status.state === 'error' ? 'text-[var(--bad)]' : 'text-[var(--muted)]'}`}>
          {status.message}
        </p>
      )}

      {connected ? (
        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={() => cloud.syncNow()}>立即同步</Button>
          <Button variant="danger" onClick={disconnect}>中斷連接</Button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-[var(--muted)]">
            只要連接一次，之後會自動保持登入。資料永遠先存在手機，雲端只是備份，沒網路也能正常記錄。
          </p>
          <TextField label="Email" value={email} onChange={setEmail} placeholder="Email" />
          <input
            aria-label="密碼"
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder="密碼"
            autoComplete="current-password"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-base outline-none focus:border-[var(--accent)]"
          />
          {error && <p role="alert" className="text-sm text-[var(--bad)]">{error}</p>}
          <Button variant="primary" className="w-full" disabled={busy || !email.trim() || !password} onClick={connect}>
            {busy ? '連接中…' : '連接雲端'}
          </Button>
        </div>
      )}
    </Card>
  );
}

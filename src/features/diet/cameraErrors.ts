export interface CameraEnv {
  hasGetUserMedia: boolean;
  protocol: string;
  hostname: string;
}

/** Turn a camera start-up failure into a message the user can act on. */
export function describeCameraError(error: unknown, env: CameraEnv): string {
  if (!env.hasGetUserMedia) return '這個環境不支援相機';
  if (env.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(env.hostname)) return '相機需要 HTTPS';
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return '沒有相機權限，請到系統設定允許後重試';
  if (name === 'NotFoundError') return '找不到相機';
  return `無法啟動相機：${error instanceof Error ? error.message : String(error)}`;
}

export const currentCameraEnv = (): CameraEnv => ({
  hasGetUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
  protocol: location.protocol,
  hostname: location.hostname,
});

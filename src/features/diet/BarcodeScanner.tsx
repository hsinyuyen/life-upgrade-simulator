import { useEffect, useState } from 'react';
import { currentCameraEnv, describeCameraError } from './cameraErrors';

type ScannerLib = typeof import('html5-qrcode');

interface BarcodeScannerProps {
  onDetected: (code: string) => void;
  /** Loads the decoder library on demand (injectable for tests); keeps app start-up light. */
  loadLib?: () => Promise<ScannerLib>;
}

const ELEMENT_ID = 'barcode-scanner-root';
const defaultLoadLib = (): Promise<ScannerLib> => import('html5-qrcode');

export function BarcodeScanner({ onDetected, loadLib = defaultLoadLib }: BarcodeScannerProps) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let scanner: InstanceType<ScannerLib['Html5Qrcode']> | null = null;

    const start = async () => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats: Formats } = await loadLib();
      if (stopped) return;
      scanner = new Html5Qrcode(ELEMENT_ID, {
        formatsToSupport: [Formats.EAN_13, Formats.EAN_8, Formats.UPC_A, Formats.UPC_E, Formats.CODE_128, Formats.ITF],
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });
      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 15,
          // Barcodes are wide and short; a square box would crop the ends off.
          qrbox: (width: number, height: number) => ({
            width: Math.floor(width * 0.92),
            height: Math.floor(Math.min(height * 0.5, width * 0.45)),
          }),
        },
        decoded => {
          if (stopped) return;
          stopped = true;
          scanner?.stop().catch(stopError => console.warn('scanner stop failed', stopError)).finally(() => onDetected(decoded));
        },
        () => undefined,
      );
    };

    start().catch(err => {
      if (!stopped) setError(describeCameraError(err, currentCameraEnv()));
    });

    return () => {
      stopped = true;
      if (scanner?.isScanning) scanner.stop().catch(stopError => console.warn('scanner stop failed', stopError));
    };
    // onDetected/loadLib are intentionally excluded: the camera must not restart on parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) return <p role="alert" className="rounded-xl bg-[var(--surface)] p-4 text-sm text-[var(--bad)]">{error}</p>;
  return <div id={ELEMENT_ID} className="overflow-hidden rounded-xl bg-black" style={{ minHeight: 220 }} />;
}

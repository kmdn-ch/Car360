import { buildIcsContent, type IcsEventInput } from '../../domain/utils/ics';
import { shareOrDownloadBytes } from '../../native/nativeFiles';

const textEncoder = new TextEncoder();

export function triggerBlobDownload(blob: Blob, filename: string): void {
  void blob.arrayBuffer().then((buf) =>
    shareOrDownloadBytes({
      bytes: new Uint8Array(buf),
      filename,
      mimeType: blob.type || 'application/octet-stream',
    })
  );
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  void shareOrDownloadBytes({
    bytes: textEncoder.encode(content),
    filename,
    mimeType,
  });
}

export function downloadIcsReminder(event: IcsEventInput): void {
  const content = buildIcsContent(event);
  downloadTextFile(
    content,
    event.filename ?? `${event.id}.ics`,
    'text/calendar;charset=utf-8'
  );
}

export async function readFileAsBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Unable to read file bytes'));
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

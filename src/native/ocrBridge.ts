import { registerPlugin } from '@capacitor/core';
import type { DocumentOcrResult } from '../intelligence/types';
import { bytesToBase64 } from '../storage/crypto';
import { isNativePluginAvailable } from './platform';

export interface Car360DocumentOcrPlugin {
  recognizeImage(options: {
    base64: string;
    mimeType: string;
    languages?: string[];
  }): Promise<{ pages: { pageNumber: number; rawText: string }[] }>;
}

const PLUGIN_NAME = 'Car360DocumentOcr';

const NativeOcrPlugin = registerPlugin<Car360DocumentOcrPlugin>(PLUGIN_NAME);

export function isNativeOcrAvailable(): boolean {
  return isNativePluginAvailable(PLUGIN_NAME);
}

/**
 * Invokes native on-device OCR (Apple Vision on iOS / Google ML Kit on Android)
 * when the Capacitor native plugin is installed. Returns null gracefully otherwise.
 */
export async function recognizeImageLocally(
  bytes: Uint8Array,
  mimeType: string
): Promise<DocumentOcrResult | null> {
  if (!isNativeOcrAvailable()) {
    return null;
  }

  const result = await NativeOcrPlugin.recognizeImage({
    base64: bytesToBase64(bytes),
    mimeType,
    languages: ['fr', 'de', 'it', 'en'],
  });

  return {
    pages: result.pages,
    source: 'os_ocr',
    warnings: [],
  };
}

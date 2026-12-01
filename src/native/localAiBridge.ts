import { registerPlugin } from '@capacitor/core';
import type { LocalSlmRuntime } from '../intelligence/slmEngine';
import { isNativePluginAvailable } from './platform';

export interface Car360LocalAiPlugin {
  isReady(): Promise<{ ready: boolean; runtimeId?: string }>;
  generateJson(options: {
    systemPrompt: string;
    userPrompt: string;
    maxTokens: number;
  }): Promise<{ text: string }>;
}

const PLUGIN_NAME = 'Car360LocalAi';

const NativeLocalAiPlugin = registerPlugin<Car360LocalAiPlugin>(PLUGIN_NAME);

/**
 * Capacitor native bridge implementing LocalSlmRuntime for Android
 * (MediaPipe LiteRT / AICore / llama.cpp) and iOS (Apple Foundation / llama.cpp).
 */
export class CapacitorLocalSlmRuntime implements LocalSlmRuntime {
  readonly runtimeId = 'capacitor-native-local-ai';

  async isReady(): Promise<boolean> {
    if (!isNativePluginAvailable(PLUGIN_NAME)) {
      return false;
    }
    try {
      const res = await NativeLocalAiPlugin.isReady();
      return Boolean(res.ready);
    } catch {
      return false;
    }
  }

  async generateJson(params: {
    systemPrompt: string;
    userPrompt: string;
    maxTokens: number;
  }): Promise<string> {
    const res = await NativeLocalAiPlugin.generateJson(params);
    return res.text;
  }
}

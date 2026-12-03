import type { LocalSlmRuntime } from './slmEngine';
import { LocalModelManager } from './modelManager';

interface WllamaLike {
  isModelLoaded(): boolean;
  loadModel(
    blobs: Blob[],
    params?: { n_ctx?: number; n_threads?: number }
  ): Promise<void>;
  createChatCompletion(options: {
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
    stream?: false;
    temperature?: number;
    max_tokens?: number;
    response_format?: { type: 'json_object' | 'text' };
  }): Promise<{
    choices: { message: { content?: string | null } }[];
  }>;
  exit(): Promise<void>;
}

/**
 * 100% local in-app LLM runtime powered by @wllama/wllama (llama.cpp WebAssembly).
 * - Loads quantized GGUF models directly from LocalModelManager (IndexedDB).
 * - Serves its WASM binary locally from /llm/wllama.wasm (zero external CDN).
 * - Runs completely offline in Chrome, Safari, Firefox, Android APK and iOS IPA.
 */
export class WllamaLocalSlmRuntime implements LocalSlmRuntime {
  readonly runtimeId = 'wllama-local-gguf';
  private readonly modelManager: LocalModelManager;
  private instance: WllamaLike | null = null;
  private loadedModelId: string | null = null;
  private loadingPromise: Promise<WllamaLike> | null = null;

  constructor(modelManager: LocalModelManager = new LocalModelManager()) {
    this.modelManager = modelManager;
  }

  private canRunInEnvironment(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof Worker !== 'undefined' &&
      typeof WebAssembly !== 'undefined'
    );
  }

  async isReady(): Promise<boolean> {
    if (!this.canRunInEnvironment()) return false;
    try {
      const model = await this.modelManager.getPrimaryInstalledGgufModel();
      return Boolean(model);
    } catch {
      return false;
    }
  }

  private async ensureLoaded(): Promise<WllamaLike> {
    const model = await this.modelManager.getPrimaryInstalledGgufModel();
    if (!model) {
      throw new Error('No local GGUF AI model installed');
    }

    if (
      this.instance &&
      this.instance.isModelLoaded() &&
      this.loadedModelId === model.id
    ) {
      return this.instance;
    }

    if (this.loadingPromise) {
      return this.loadingPromise;
    }

    this.loadingPromise = (async () => {
      if (this.instance) {
        await this.instance.exit().catch(() => undefined);
        this.instance = null;
        this.loadedModelId = null;
      }

      const bytes = await this.modelManager.getModelBytes(model.id);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error(`Missing model bytes for "${model.id}"`);
      }

      const { Wllama } = await import('@wllama/wllama');
      const origin =
        typeof window !== 'undefined' &&
        window.location &&
        window.location.origin &&
        window.location.origin !== 'null'
          ? window.location.origin
          : '';
      const wasmUrl = `${origin}/llm/wllama.wasm`;

      const wllama = new Wllama(
        { default: wasmUrl },
        {
          allowOffline: true,
          suppressNativeLog: true,
        }
      );

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], {
        type: 'application/octet-stream',
      });

      await wllama.loadModel([blob], {
        n_ctx: 4096,
      });

      this.instance = wllama as unknown as WllamaLike;
      this.loadedModelId = model.id;
      return this.instance;
    })().finally(() => {
      this.loadingPromise = null;
    });

    return this.loadingPromise;
  }

  async generateJson(params: {
    systemPrompt: string;
    userPrompt: string;
    maxTokens: number;
  }): Promise<string> {
    const wllama = await this.ensureLoaded();
    const res = await wllama.createChatCompletion({
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
      stream: false,
      temperature: 0.05,
      max_tokens: params.maxTokens,
      response_format: { type: 'json_object' },
    });
    return res.choices[0]?.message?.content ?? '{}';
  }

  async unload(): Promise<void> {
    if (this.instance) {
      await this.instance.exit().catch(() => undefined);
      this.instance = null;
      this.loadedModelId = null;
    }
  }
}

export const sharedWllamaRuntime = new WllamaLocalSlmRuntime();

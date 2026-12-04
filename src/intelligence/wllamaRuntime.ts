import type { LocalSlmRuntime } from './slmEngine';
import { LocalModelManager } from './modelManager';

interface WllamaLike {
  isModelLoaded(): boolean;
  loadModel(
    blobs: Blob[],
    params?: {
      n_ctx?: number;
      n_batch?: number;
      n_parallel?: number;
      n_threads?: number;
      n_gpu_layers?: number;
      warmup?: boolean;
    }
  ): Promise<void>;
  createChatCompletion(options: {
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
    stream?: false;
    abortSignal?: AbortSignal;
    temperature?: number;
    max_tokens?: number;
    response_format?: { type: 'json_object' | 'text' };
  }): Promise<{
    choices: { message: { content?: string | null } }[];
  }>;
  exit(): Promise<void>;
}

const LOCAL_SLM_TIMEOUT_MS = 45_000;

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

      // Zero-copy Blob avoids doubling RAM (~1.1 GB -> ~2.2 GB) on 1.5B GGUF models
      const blob = new Blob([bytes as unknown as BlobPart], {
        type: 'application/octet-stream',
      });

      const loadOptions = {
        n_ctx: 2048,
        n_batch: 512,
        n_parallel: 1,
        warmup: false,
      };

      const initWithParams = async (extra: { n_gpu_layers?: number } = {}) => {
        const inst = new Wllama(
          { default: wasmUrl },
          {
            allowOffline: true,
            suppressNativeLog: true,
          }
        );
        try {
          await inst.loadModel([blob], { ...loadOptions, ...extra });
          return inst;
        } catch (err) {
          await inst.exit().catch(() => undefined);
          throw err;
        }
      };

      const startedAt = Date.now();
      console.log(
        `[Car360 AI] Loading local model "${model.id}" (${Math.round(bytes.byteLength / (1024 * 1024))} MiB)...`
      );

      let wllama;
      try {
        wllama = await initWithParams();
      } catch (gpuErr) {
        // Retry purely on multi-thread CPU WASM if WebGPU buffer limits fail on 1.5B models
        console.warn(
          '[Car360 AI] Initial wllama load failed, retrying with CPU-only WASM:',
          gpuErr instanceof Error ? gpuErr.message : String(gpuErr)
        );
        wllama = await initWithParams({ n_gpu_layers: 0 });
      }

      console.log(
        `[Car360 AI] Model "${model.id}" loaded in ${Date.now() - startedAt} ms`
      );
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
    const startedAt = Date.now();
    const wllama = await this.ensureLoaded();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOCAL_SLM_TIMEOUT_MS);
    try {
      const res = await wllama.createChatCompletion({
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
        stream: false,
        abortSignal: controller.signal,
        temperature: 0.05,
        max_tokens: params.maxTokens,
        response_format: { type: 'json_object' },
      });
      const content = res.choices[0]?.message?.content ?? '{}';
      console.log(
        `[Car360 AI] Inference finished in ${Date.now() - startedAt} ms (${content.length} chars)`
      );
      return content;
    } finally {
      clearTimeout(timer);
    }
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

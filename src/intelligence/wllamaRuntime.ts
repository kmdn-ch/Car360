import type { LocalSlmRuntime } from './slmEngine';
import { LocalModelManager } from './modelManager';

interface WllamaStreamChunk {
  choices?: { delta?: { content?: string | null } }[];
}

interface WllamaLike {
  isModelLoaded(): boolean;
  isMultithread?(): boolean;
  getNumThreads?(): number;
  isSupportWebGPU?(): boolean;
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
    stream: true;
    abortSignal?: AbortSignal;
    temperature?: number;
    max_tokens?: number;
    response_format?: { type: 'json_object' | 'text' };
  }): Promise<AsyncIterable<WllamaStreamChunk>>;
  exit(): Promise<void>;
}

const LOCAL_SLM_TIMEOUT_MS = 60_000;

export function isCompleteJsonObject(text: string): boolean {
  const start = text.indexOf('{');
  if (start === -1) return false;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return true;
    }
  }
  return false;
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

      // Zero-copy Blob avoids doubling RAM (~1.1 GB -> ~2.2 GB) on 1.5B GGUF models
      const blob = new Blob([bytes as unknown as BlobPart], {
        type: 'application/octet-stream',
      });

      const hwThreads =
        typeof navigator !== 'undefined' && navigator.hardwareConcurrency
          ? Math.min(8, Math.max(2, Math.floor(navigator.hardwareConcurrency / 2)))
          : 4;

      const loadOptions = {
        n_ctx: 1536,
        n_batch: 512,
        n_parallel: 1,
        n_threads: hwThreads,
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
        `[Car360 AI] Loading local model "${model.id}" (${Math.round(bytes.byteLength / (1024 * 1024))} MiB, crossOriginIsolated=${String(typeof self !== 'undefined' && Boolean(self.crossOriginIsolated))})...`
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

      const loadedLike = wllama as unknown as WllamaLike;
      console.log(
        `[Car360 AI] Model "${model.id}" loaded in ${Date.now() - startedAt} ms (multithread=${String(loadedLike.isMultithread?.())}, threads=${String(loadedLike.getNumThreads?.())}, webgpu=${String(loadedLike.isSupportWebGPU?.())})`
      );
      this.instance = loadedLike;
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
    let timedOut = false;
    let stoppedEarly = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, LOCAL_SLM_TIMEOUT_MS);

    let accumulated = '';
    try {
      const stream = await wllama.createChatCompletion({
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
        stream: true,
        abortSignal: controller.signal,
        temperature: 0.05,
        max_tokens: params.maxTokens,
        response_format: { type: 'json_object' },
      });

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) {
          accumulated += delta;
          if (isCompleteJsonObject(accumulated)) {
            stoppedEarly = true;
            controller.abort();
            break;
          }
        }
      }

      console.log(
        `[Car360 AI] Inference finished in ${Date.now() - startedAt} ms (${accumulated.length} chars${stoppedEarly ? ', early-stop' : ''})`
      );
      return accumulated || '{}';
    } catch (err) {
      if (stoppedEarly && accumulated.includes('{')) {
        console.log(
          `[Car360 AI] Inference finished in ${Date.now() - startedAt} ms (${accumulated.length} chars, early-stop)`
        );
        return accumulated;
      }
      // If timeout fired after Qwen already emitted partial JSON fields, recover them instead of discarding
      if (timedOut && accumulated.includes('{') && accumulated.includes(':')) {
        console.warn(
          `[Car360 AI] Timeout after ${Date.now() - startedAt} ms — recovering partial JSON (${accumulated.length} chars)`
        );
        return accumulated;
      }
      throw err;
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

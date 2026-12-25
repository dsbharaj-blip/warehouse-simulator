export interface SandboxEvalResult {
  ok: boolean;
  selectedIndex: number;
  usedFallback: boolean;
  durationMs: number;
  error?: string;
  timedOut?: boolean;
}

const SANDBOX_WORKER_SOURCE = `
"use strict";
self.onmessage = function(ev) {
  const { code, candidates, ctx } = ev.data || {};
  const t0 = performance.now();
  try {
    const blockedFetch = () => { throw new Error("Network access is blocked in Strategy Sandbox."); };
    const fn = new Function(
      "candidates",
      "ctx",
      "fetch",
      "XMLHttpRequest",
      "importScripts",
      "WebSocket",
      "'use strict';\\n" + String(code || "") + "\\nif (typeof select !== 'function') { throw new Error('Define a function named select(candidates, ctx).'); }\\nreturn select(candidates, ctx);"
    );
    const out = fn(candidates, ctx, blockedFetch, undefined, undefined, undefined);
    const durationMs = performance.now() - t0;
    if (typeof out !== "number" || !Number.isFinite(out) || !Number.isInteger(out)) {
      self.postMessage({
        ok: false,
        durationMs,
        error: "select(candidates, ctx) must return an integer index, got: " + String(out)
      });
      return;
    }
    if (!Array.isArray(candidates) || out < 0 || out >= candidates.length) {
      self.postMessage({
        ok: false,
        durationMs,
        error: "Returned index " + out + " is out of range [0.." + Math.max(0, (candidates?.length || 1) - 1) + "]."
      });
      return;
    }
    self.postMessage({ ok: true, selectedIndex: out, durationMs });
  } catch (err) {
    const durationMs = performance.now() - t0;
    self.postMessage({
      ok: false,
      durationMs,
      error: err && err.message ? String(err.message) : String(err)
    });
  }
};
`;

/**
 * Runs user-supplied JavaScript strategy code inside an isolated Blob Web Worker
 * with a hard timeout enforced via worker.terminate(). Never runs user code on the main thread.
 */
export function runStrategyInSandbox(
  code: string,
  candidates: Record<string, unknown>[],
  ctx: Record<string, unknown>,
  timeoutMs = 120,
): Promise<SandboxEvalResult> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
      resolve({
        ok: false,
        selectedIndex: 0,
        usedFallback: true,
        durationMs: performance.now() - t0,
        error: 'Web Worker sandbox unavailable in this environment; fell back to default.',
      });
      return;
    }

    const blob = new Blob([SANDBOX_WORKER_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    let settled = false;
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (worker) {
        worker.terminate();
        worker = null;
      }
      URL.revokeObjectURL(url);
    };

    try {
      worker = new Worker(url);
    } catch (err) {
      cleanup();
      resolve({
        ok: false,
        selectedIndex: 0,
        usedFallback: true,
        durationMs: performance.now() - t0,
        error: `Failed to spawn sandbox worker: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }

    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: false,
        selectedIndex: 0,
        usedFallback: true,
        timedOut: true,
        durationMs: performance.now() - t0,
        error: `Execution exceeded ${timeoutMs}ms limit (possible infinite loop). Terminated and fell back to default.`,
      });
    }, timeoutMs);

    worker.onmessage = (ev: MessageEvent) => {
      if (settled) return;
      settled = true;
      const data = ev.data as {
        ok: boolean;
        selectedIndex?: number;
        durationMs?: number;
        error?: string;
      };
      cleanup();
      if (data.ok && typeof data.selectedIndex === 'number') {
        resolve({
          ok: true,
          selectedIndex: data.selectedIndex,
          usedFallback: false,
          durationMs: data.durationMs ?? performance.now() - t0,
        });
      } else {
        resolve({
          ok: false,
          selectedIndex: 0,
          usedFallback: true,
          durationMs: data.durationMs ?? performance.now() - t0,
          error: data.error ?? 'Unknown strategy error; fell back to default.',
        });
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: false,
        selectedIndex: 0,
        usedFallback: true,
        durationMs: performance.now() - t0,
        error: `Sandbox runtime error: ${err.message || 'Execution failed'}. Fell back to default.`,
      });
    };

    worker.postMessage({ code, candidates, ctx });
  });
}

import type { Page } from '@playwright/test';

/** Existing presentation fixtures exercise UI states through the compute protocol. */
export async function usePlayerPresentationFixtures(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const RealWorker = window.Worker;
    window.Worker = class extends EventTarget {
      constructor(url: string | URL, options?: WorkerOptions) {
        super();
        if (!String(url).includes('player-compute.worker')) return new RealWorker(url, options);
      }

      postMessage(data: { type: string; id: number; payload: ArrayBuffer }): void {
        if (data.type !== 'compute') return;
        const profile = JSON.parse(new TextDecoder().decode(data.payload));
        queueMicrotask(() =>
          this.dispatchEvent(
            new MessageEvent('message', {
              data: { type: 'profile', id: data.id, profile }
            })
          )
        );
      }

      terminate(): void {}
    } as typeof Worker;
  });
}

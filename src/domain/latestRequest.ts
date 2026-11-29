/** Latest-only async navigation requests.
 * Prevent stale artist/album/playlist responses rendering after navigation,
 * profile switching, or a quick sequence of selections.
 */
export class LatestRequest {
  private current: AbortController | null = null;

  run<T>(
    load: (signal: AbortSignal) => Promise<T>,
    success: (result: T) => void,
    failure: (error: unknown) => void,
  ): void {
    this.cancel();
    const controller = new AbortController();
    this.current = controller;
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return null;
      return load(controller.signal);
    }).then(result => {
      if (result !== null && !controller.signal.aborted &&
          this.current === controller) success(result);
    }).catch(error => {
      if (!controller.signal.aborted && this.current === controller) failure(error);
    });
  }

  cancel(): void {
    this.current?.abort();
    this.current = null;
  }
}

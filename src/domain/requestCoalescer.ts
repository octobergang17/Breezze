/** Concurrent callers share a request, not a cache entry. Each may cancel
 * independently; the underlying work stops when the final caller leaves. */
export function createRequestCoalescer<T>(maxPending = 128) {
  type Entry = { controller: AbortController; task: Promise<T>; subscribers: number };
  const pending = new Map<string, Entry>();
  return function request(key: string, start: (signal: AbortSignal) => Promise<T>,
                          signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    let entry = pending.get(key);
    if (!entry) {
      const controller = new AbortController();
      const task = Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return start(controller.signal);
      });
      entry = {controller, task, subscribers:0};
      if (pending.size < maxPending) pending.set(key, entry);
      const current = entry;
      const remove = () => { if (pending.get(key) === current) pending.delete(key); };
      task.then(remove, remove);
    }
    const current = entry;
    current.subscribers++;
    return new Promise<T>((resolve, reject) => {
      let active = true;
      function release() {
        if (!active) return false;
        active = false;
        signal?.removeEventListener("abort", cancel);
        current.subscribers--;
        return true;
      }
      function cancel() {
        if (!release()) return;
        if (current.subscribers === 0) {
          if (pending.get(key) === current) pending.delete(key);
          current.controller.abort();
        }
        reject(signal?.reason);
      }
      signal?.addEventListener("abort", cancel, {once:true});
      current.task.then(
        value => { if (release()) resolve(value); },
        error => { if (release()) reject(error); },
      );
    });
  };
}

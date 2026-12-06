import { mixGains } from "../domain/mixGains";

/** The outgoing media element is already playing. The incoming element remains
 * the only source of player state and listening receipts during the overlap. */
export class AutoMixTransition {
  private outgoing: HTMLAudioElement | null = null;
  private incoming: HTMLAudioElement | null = null;
  private timer = 0;
  private level = 1;
  private overlapSeconds = 0;
  private deadline = 0;

  begin(element: HTMLAudioElement, volume: number) {
    this.stop();
    this.outgoing = element;
    this.level = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume / 100)) : 0;
    this.deadline = performance.now()+4000;
    this.overlapSeconds = Math.max(0.1, element.duration - element.currentTime);
    this.timer = globalThis.window.setInterval(() => this.tick(), 40);
  }

  retain(element: HTMLAudioElement) {
    if (element !== this.outgoing) return false;
    // React has removed the old player. Reattach its existing decoder until the fade ends.
    element.hidden = true;
    document.body.append(element);
    void element.play().catch(()=>{if(this.outgoing===element)this.stop();});
    return true;
  }

  attach(element: HTMLAudioElement) {
    if (!this.outgoing) return;
    this.incoming = element;
    this.tick();
  }

  setVolume(volume: number) {
    this.level = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume / 100)) : 0;
    this.tick();
  }

  private tick() {
    const old = this.outgoing;
    if (!old) return;
    if (performance.now() >= this.deadline || old.ended || old.paused || old.error || !Number.isFinite(old.duration)) {
      this.stop();
      return;
    }
    const share = Math.min(1, Math.max(0, (old.duration - old.currentTime) / this.overlapSeconds));
    const incoming = this.incoming;
    // Preserve the audible tail until the next decoder is actually ready.
    const ready = !!incoming && !incoming.paused && !incoming.ended && !incoming.error && incoming.readyState >= 3;
    const gains = mixGains(ready ? 1 - share : 0, this.level);
    old.volume = gains.outgoing;
    if (incoming) incoming.volume = gains.incoming;
  }

  stop() {
    clearInterval(this.timer);
    if (this.incoming) this.incoming.volume = this.level;
    this.outgoing?.pause();
    if (this.outgoing?.parentElement === document.body) this.outgoing.remove();
    this.outgoing = null;
    this.incoming = null;
  }
}

import {crossfadeGains} from "../domain/crossfadeGains";

/** Keep the outgoing decoder audible until the incoming one has actually
 * started. The incoming element remains the only source of player state. */
export class AutoMixTransition {
  private outgoing: HTMLAudioElement | null = null;
  private incoming: HTMLAudioElement | null = null;
  private timer = 0;
  private level = 1;
  private overlapSeconds: number | null = null;
  private deadline = 0;

  begin(element: HTMLAudioElement, volume: number, overlapLimit=3) {
    this.stop();
    this.outgoing = element;
    this.level = Math.max(0,Math.min(1,volume / 100));
    // Allow the configured overlap, with a bounded grace period for startup.
    const seconds=Number.isFinite(overlapLimit)?Math.max(2,Math.min(12,overlapLimit)):3;
    this.deadline = performance.now()+(seconds+1)*1000;
    this.overlapSeconds = null;
    this.timer = globalThis.window.setInterval(() => this.tick(), 40);
  }

  retain(element: HTMLAudioElement) {
    if (element !== this.outgoing) return false;
    element.hidden = true;
    document.body.append(element);
    void element.play().catch(()=>{if(this.outgoing===element)this.stop();});
    return true;
  }

  attach(element: HTMLAudioElement) {
    if (!this.outgoing) return;
    this.incoming = element;
    element.volume=0;
    this.tick();
  }

  setVolume(volume: number) {
    if(!Number.isFinite(volume))return;
    this.level = Math.max(0,Math.min(1,volume / 100));
    this.tick();
  }

  private tick() {
    const old = this.outgoing;
    if (!old) return;
    if (performance.now() >= this.deadline || old.ended || old.paused || old.error || !Number.isFinite(old.duration)) {
      this.stop();
      return;
    }
    const incoming=this.incoming;
    // HAVE_FUTURE_DATA and time advancement distinguish decoded playback
    // from a pending play() call. Do not attenuate the only audible side.
    if(!incoming||incoming.paused||incoming.ended||incoming.error||incoming.readyState<3||incoming.currentTime<=0){
      this.overlapSeconds=null;
      old.volume=this.level;
      if(incoming)incoming.volume=0;
      return;
    }
    const remaining=Math.max(0,old.duration-old.currentTime);
    if(this.overlapSeconds===null)this.overlapSeconds=Math.max(0.1,remaining);
    const gain=crossfadeGains(1-remaining/this.overlapSeconds,this.level);
    old.volume=gain.outgoing;
    incoming.volume=gain.incoming;
  }

  stop() {
    clearInterval(this.timer);
    if (this.incoming) this.incoming.volume = this.level;
    this.outgoing?.pause();
    if (this.outgoing?.parentElement === document.body) this.outgoing.remove();
    this.outgoing = null;
    this.incoming = null;
    this.overlapSeconds=null;
  }
}

/** Bounded lack-of-progress detector. Only real forward or backward media
 * movement resets the deadline; repeated identical events cannot hide a stall.
 * The renderer arms on playback intent and clears on pause, end, error or cleanup.
 */
type Schedule = (callback:()=>void) => () => void;
const scheduleDefault:Schedule = callback => {
  const timer = setTimeout(callback,25000);
  return () => clearTimeout(timer);
};
export class MediaProgressWatchdog {
  private cancel: (()=>void)|undefined;
  private lastPosition = 0;
  private expired = false;
  private readonly onStall:()=>void;
  private readonly schedule:Schedule;
  constructor(onStall:()=>void, schedule:Schedule=scheduleDefault) {
    this.onStall=onStall;
    this.schedule=schedule;
  }
  arm(position:number) {
    if(this.cancel||this.expired)return;
    this.lastPosition=Number.isFinite(position)?position:0;
    this.cancel=this.schedule(()=>{
      this.cancel=undefined;
      this.expired=true;
      this.onStall();
    });
  }
  observe(position:number) {
    if(!this.cancel||!Number.isFinite(position)||Math.abs(position-this.lastPosition)<=0.05)return;
    this.clear();
    this.arm(position);
  }
  clear() {
    this.cancel?.();
    this.cancel=undefined;
    this.expired=false;
  }
}

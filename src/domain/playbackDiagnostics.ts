/**
 * Aggregate runtime-only player evidence. No track, profile, URL, messages, or
 * timestamps leave this class; nothing is stored or sent. PLAYING is a player
 * event, not proof of physical audio output.
 */
export type PlaybackRuntime = "web" | "android" | "ios" | "desktop" | "unknown";
export type DiagnosticProvider =
  | "addon" | "ytmusic" | "publisher" | "internet_archive" | "wikimedia_commons" | "local" | "unknown";
type Failure = "resolve" | "media" | "blocked";
type Signal =
  | "READY" | "PLAYING" | "BUFFERING" | "PAUSED" | "ENDED" | "SEEKING" | "SWITCH"
  | "ERROR" | "BLOCKED" | "AUTOPLAY_BLOCKED" | "POSITION";

const RUNTIMES: readonly PlaybackRuntime[] = ["web", "android", "ios", "desktop", "unknown"];
const PROVIDERS: readonly DiagnosticProvider[] = [
  "addon", "ytmusic", "publisher", "internet_archive", "wikimedia_commons", "local", "unknown",
];
const MAX_INTERVAL_MS = 10 * 60_000;
export function diagnosticProvider(value: string): DiagnosticProvider {
  return PROVIDERS.includes(value as DiagnosticProvider) ? value as DiagnosticProvider : "unknown";
}

interface Counters {
  starts: number;
  tapSamples: number;
  tapTotalMs: number;
  bufferCount: number;
  bufferTotalMs: number;
  failures: Record<Failure, number>;
  autoplayInterventions: number;
  retryMediaErrors: number;
  retryBlocks: number;
  recoveryStarts: number;
}
export interface PlaybackDiagnosticRow extends Counters {
  provider: DiagnosticProvider;
  averageTapToStartMs: number | null;
}
export interface PlaybackDiagnosticSnapshot {
  runtime: PlaybackRuntime;
  rows: PlaybackDiagnosticRow[];
}
interface Attempt {
  requestId: number;
  provider: DiagnosticProvider;
  tappedAt: number | null;
  started: boolean;
  interrupted: boolean;
  seeking: boolean;
  canBuffer: boolean;
  bufferingAt: number | null;
  awaitingRecovery: boolean;
}

export class PlaybackDiagnostics {
  private runtime: PlaybackRuntime;
  private clock: () => number;
  private current: Attempt | null = null;
  private rows = new Map<DiagnosticProvider, Counters>();

  constructor(runtime: PlaybackRuntime, clock: () => number = () => performance.now()) {
    this.runtime = RUNTIMES.includes(runtime) ? runtime : "unknown";
    this.clock = clock;
  }

  private counters(provider: DiagnosticProvider): Counters {
    let row = this.rows.get(provider);
    if (!row) {
      row = {starts:0, tapSamples:0, tapTotalMs:0, bufferCount:0, bufferTotalMs:0,
        failures:{resolve:0, media:0, blocked:0}, autoplayInterventions:0,
        retryMediaErrors:0,retryBlocks:0,recoveryStarts:0};
      this.rows.set(provider,row);
    }
    return row;
  }

  private duration(since: number, now: number): number | null {
    const ms = now - since;
    return Number.isFinite(ms) && ms >= 0 && ms <= MAX_INTERVAL_MS ? Math.round(ms) : null;
  }

  private closeBuffer(attempt: Attempt) {
    if (attempt.bufferingAt === null) return;
    const value = this.duration(attempt.bufferingAt,this.clock());
    attempt.bufferingAt = null;
    if (value !== null) this.counters(attempt.provider).bufferTotalMs += value;
  }

  begin(requestId: number, provider: string, cause: "tap" | "automatic" = "automatic") {
    this.cancel();
    this.current = {requestId,provider:diagnosticProvider(provider),
      tappedAt:cause === "tap" ? this.clock() : null,started:false,
      interrupted:false,seeking:false,canBuffer:false,bufferingAt:null,awaitingRecovery:false};
  }

  /** Keep the original startup clock across automatic same-recording retries. */
  continueAttempt(oldRequestId: number, newRequestId: number, provider?: string) {
    const attempt=this.current;
    if (!attempt || attempt.requestId !== oldRequestId) return;
    this.closeBuffer(attempt);
    attempt.requestId=newRequestId;
    attempt.interrupted=false;
    attempt.seeking=false;
    attempt.canBuffer=false;
    if (provider !== undefined) attempt.provider=diagnosticProvider(provider);
  }

  setProvider(requestId: number, provider: string) {
    const attempt=this.current;
    if (!attempt || attempt.requestId !== requestId) return;
    const next = diagnosticProvider(provider);
    if (attempt.provider === next) return;
    this.closeBuffer(attempt);
    attempt.provider=next;
  }

  /** Record an actual failed transport before automatic same-recording retry.
   * Attribute failure to the current source; keep the original startup clock.
   * A recovery is counted only when a later player emits PLAYING. */
  retry(requestId: number, reason: "media" | "blocked") {
    const attempt=this.current;
    if (!attempt || attempt.requestId!==requestId ||
        (reason!=="media" && reason!=="blocked")) return;
    this.closeBuffer(attempt);
    const row=this.counters(attempt.provider);
    if (reason==="media") row.retryMediaErrors++;
    else row.retryBlocks++;
    attempt.awaitingRecovery=true;
    attempt.canBuffer=false;
  }

  /** An explicit tap after autoplay is blocked, never a programmatic play call. */
  tap(requestId: number) {
    const attempt=this.current;
    if (!attempt || attempt.requestId !== requestId || attempt.started) return;
    attempt.tappedAt=this.clock();
    attempt.interrupted=false;
  }

  observe(requestId: number, signal: Signal) {
    const attempt=this.current;
    if (!attempt || attempt.requestId !== requestId) return;
    if (signal === "PLAYING") {
      this.closeBuffer(attempt);
      attempt.seeking=false;
      attempt.canBuffer=true;
      if (attempt.awaitingRecovery) {
        this.counters(attempt.provider).recoveryStarts++;
        attempt.awaitingRecovery=false;
      }
      if (!attempt.started) {
        const row=this.counters(attempt.provider);
        row.starts++;
        if (attempt.tappedAt !== null) {
          const elapsed=this.duration(attempt.tappedAt,this.clock());
          if (elapsed !== null) {
            row.tapSamples++;
            row.tapTotalMs+=elapsed;
          }
        }
        attempt.tappedAt=null;
        attempt.started=true;
      }
    } else if (signal === "BUFFERING") {
      if (attempt.canBuffer && !attempt.seeking && attempt.bufferingAt === null) {
        attempt.bufferingAt=this.clock();
        this.counters(attempt.provider).bufferCount++;
      }
    } else if (signal === "AUTOPLAY_BLOCKED") {
      this.closeBuffer(attempt);
      if (!attempt.interrupted) {
        this.counters(attempt.provider).autoplayInterventions++;
        attempt.interrupted=true;
      }
      attempt.tappedAt=null;
      attempt.canBuffer=false;
    } else if (signal === "SEEKING" || signal === "PAUSED" || signal === "SWITCH") {
      this.closeBuffer(attempt);
      if (signal === "SEEKING") attempt.seeking=true;
      if (signal === "SWITCH") attempt.seeking=false;
      attempt.canBuffer=false;
    } else if (signal === "ENDED") {
      this.closeBuffer(attempt);
      attempt.canBuffer=false;
      // Repeat-one can resume this request. Never record its initial tap twice.
    } else if (signal === "ERROR" || signal === "BLOCKED") {
      this.fail(requestId,signal === "ERROR" ? "media" : "blocked");
    }
  }

  fail(requestId: number, stage: Failure) {
    const attempt=this.current;
    if (!attempt || attempt.requestId !== requestId ||
        (stage !== "resolve" && stage !== "media" && stage !== "blocked")) return;
    this.counters(attempt.provider).failures[stage]++;
    this.cancel();
  }

  cancel() {
    if (this.current) this.closeBuffer(this.current);
    this.current=null;
  }

  clear() {
    this.current=null;
    this.rows.clear();
  }

  snapshot(): PlaybackDiagnosticSnapshot {
    const rows: PlaybackDiagnosticRow[]=[];
    for (const provider of PROVIDERS) {
      const row=this.rows.get(provider);
      if (row) rows.push({provider,...row,failures:{...row.failures},
        averageTapToStartMs:row.tapSamples ? Math.round(row.tapTotalMs/row.tapSamples) : null});
    }
    return {runtime:this.runtime,rows};
  }
}

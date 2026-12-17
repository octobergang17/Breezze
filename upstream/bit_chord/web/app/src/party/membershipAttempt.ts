/** Single-flight lifecycle for membership mutations; cancellation invalidates the
 * result but does not unlock a new mutation until the old request is settled. */
export class MembershipAttemptGate {
  private sequence = 0;
  private pending: number | null = null;
  get busy(): boolean { return this.pending !== null; }
  begin(): number | null {
    if (this.busy) return null;
    this.pending = ++this.sequence;
    return this.pending;
  }
  isCurrent(attempt: number): boolean {
    return this.pending === attempt && this.sequence === attempt;
  }
  cancel(): void { this.sequence++; }
  finish(attempt: number): void {
    if (this.pending === attempt) this.pending = null;
  }
}

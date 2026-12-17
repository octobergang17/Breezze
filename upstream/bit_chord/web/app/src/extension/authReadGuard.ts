/** Prevents an older account-state request from overwriting a newer channel or sign-out event. */
export class AuthReadGuard {
  private revision = 0;

  begin(): number {
    this.revision++;
    return this.revision;
  }

  invalidate(): void {
    this.revision++;
  }

  isCurrent(token: number): boolean {
    return token === this.revision;
  }
}

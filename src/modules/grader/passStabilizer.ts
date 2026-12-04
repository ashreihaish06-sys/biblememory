/**
 * 실시간(interim) 텍스트 흔들림으로 인한 성급한 통과를 막는다.
 * 통과 조건이 stableMs 동안 유지되거나, 확정(final) 텍스트로 판정된 경우에만 통과를 확정한다.
 */
export class PassStabilizer {
  private since: number | null = null;

  constructor(private readonly stableMs = 600) {}

  update(passing: boolean, now: number, opts: { final?: boolean } = {}): boolean {
    if (!passing) {
      this.since = null;
      return false;
    }
    if (opts.final) return true;
    if (this.since === null) this.since = now;
    return now - this.since >= this.stableMs;
  }

  reset(): void {
    this.since = null;
  }
}

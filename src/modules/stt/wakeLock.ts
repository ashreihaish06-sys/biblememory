interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: "release", cb: () => void): void;
}

/**
 * 암송 중 화면 꺼짐 방지. 탭이 백그라운드로 갔다 돌아오면 자동 재획득하고,
 * release()로 반드시 해제한다. 미지원 브라우저에서는 조용히 무시한다.
 */
export class WakeLockManager {
  private sentinel: WakeLockSentinelLike | null = null;
  private wanted = false;
  private readonly onVisibility = () => {
    if (this.wanted && document.visibilityState === "visible" && !this.sentinel) void this.request();
  };

  async acquire(): Promise<boolean> {
    this.wanted = true;
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
    return this.request();
  }

  async release(): Promise<void> {
    this.wanted = false;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
    const s = this.sentinel;
    this.sentinel = null;
    if (s) {
      try {
        await s.release();
      } catch {
        /* 이미 해제됨 */
      }
    }
  }

  get active(): boolean {
    return this.sentinel !== null;
  }

  private async request(): Promise<boolean> {
    const nav = typeof navigator !== "undefined" ? (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<WakeLockSentinelLike> } }) : undefined;
    if (!nav?.wakeLock) return false;
    try {
      const s = await nav.wakeLock.request("screen");
      if (!this.wanted) {
        await s.release();
        return false;
      }
      this.sentinel = s;
      s.addEventListener("release", () => {
        if (this.sentinel === s) this.sentinel = null;
      });
      return true;
    } catch {
      return false;
    }
  }
}

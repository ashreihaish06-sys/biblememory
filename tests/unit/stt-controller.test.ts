import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { LongSttController, type SttSnapshot } from "@/modules/stt/controller";
import { createMockRecognitionFactory, type MockRecognitionFactory } from "@/modules/stt/adapters/mockAdapter";

function setup(opts: Partial<ConstructorParameters<typeof LongSttController>[0]> = {}) {
  const factory: MockRecognitionFactory = createMockRecognitionFactory();
  const snapshots: SttSnapshot[] = [];
  const controller = new LongSttController({
    factory: factory.create,
    mode: "continuous",
    restartDelayMs: 100,
    watchdogMs: 10_000,
    onUpdate: (s) => snapshots.push(s),
    ...opts,
  });
  const last = () => snapshots[snapshots.length - 1];
  return { factory, controller, snapshots, last };
}

describe("LongSttController", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("configures recognition for Korean and starts listening", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    expect(rec.lang).toBe("ko-KR");
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.startCalls).toBe(1);
    rec.emitStart();
    expect(last().status).toBe("listening");
  });

  it("uses continuous=false in restart mode", () => {
    const { factory, controller } = setup({ mode: "restart" });
    controller.start();
    expect(factory.latest().continuous).toBe(false);
  });

  it("shows committed + interim text while speaking", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "사랑하는 자여", isFinal: true }, { transcript: "네 영혼이", isFinal: false }]);
    expect(last().finalText).toBe("사랑하는 자여");
    expect(last().interimText).toBe("네 영혼이");
    expect(last().transcript).toBe("사랑하는 자여 네 영혼이");
  });

  it("keeps the whole long verse across 5 forced onend restarts", () => {
    const { factory, controller, last } = setup();
    const segments = [
      "복 있는 사람은 악인들의 꾀를 따르지 아니하며",
      "죄인들의 길에 서지 아니하며 오만한 자들의 자리에 앉지 아니하고",
      "오직 여호와의 율법을 즐거워하여 그의 율법을 주야로 묵상하는도다",
      "그는 시냇가에 심은 나무가 철을 따라 열매를 맺으며",
      "그 잎사귀가 마르지 아니함 같으니",
      "그가 하는 모든 일이 다 형통하리로다",
    ];
    controller.start();
    segments.forEach((seg, i) => {
      const rec = factory.latest();
      rec.emitStart();
      rec.emitResults([{ transcript: seg, isFinal: true }]);
      if (i < segments.length - 1) {
        rec.emitEnd();
        vi.advanceTimersByTime(100);
      }
    });
    expect(factory.instances).toHaveLength(6);
    expect(last().restarts).toBe(5);
    expect(last().transcript).toBe(segments.join(" "));
  });

  it("commits the pending interim text when the session ends without a final", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "하나님이 세상을", isFinal: false }]);
    rec.emitEnd();
    vi.advanceTimersByTime(100);
    const rec2 = factory.latest();
    rec2.emitStart();
    rec2.emitResults([{ transcript: "이처럼 사랑하사", isFinal: true }]);
    expect(last().transcript).toBe("하나님이 세상을 이처럼 사랑하사");
  });

  it("removes Android cumulative duplicates in continuous mode", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "사랑하는 자여", isFinal: true }]);
    rec.emitResults([
      { transcript: "사랑하는 자여", isFinal: true },
      { transcript: "사랑하는 자여 네 영혼이 잘됨 같이", isFinal: true },
    ], 1);
    expect(last().transcript).toBe("사랑하는 자여 네 영혼이 잘됨 같이");
  });

  it("stops restarting after a manual stop and keeps the text", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "구하라 그러면", isFinal: true }, { transcript: "너희에게 주실 것이요", isFinal: false }]);
    controller.stop();
    expect(last().status).toBe("stopped");
    expect(last().transcript).toBe("구하라 그러면 너희에게 주실 것이요");
    rec.emitEnd();
    vi.advanceTimersByTime(1000);
    expect(factory.instances).toHaveLength(1);
    expect(rec.abortCalls + rec.stopCalls).toBeGreaterThan(0);
  });

  it("treats permission errors as fatal", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitError("not-allowed");
    rec.emitEnd();
    vi.advanceTimersByTime(1000);
    expect(last().status).toBe("error");
    expect(last().error).toBe("not-allowed");
    expect(factory.instances).toHaveLength(1);
  });

  it("recovers from no-speech errors by restarting", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitError("no-speech");
    rec.emitEnd();
    vi.advanceTimersByTime(100);
    expect(factory.instances).toHaveLength(2);
    expect(last().status).toBe("restarting");
  });

  it("retries when start() throws InvalidStateError", () => {
    const factory = createMockRecognitionFactory({ throwOnStartTimes: 1 });
    const controller = new LongSttController({ factory: factory.create, mode: "continuous", restartDelayMs: 100 });
    controller.start();
    expect(factory.latest().startCalls).toBe(1);
    vi.advanceTimersByTime(100);
    expect(factory.instances.length).toBe(2);
    expect(factory.latest().startCalls).toBe(1);
  });

  it("forces a restart when the engine hangs without events (watchdog)", () => {
    const { factory, controller, last } = setup({ watchdogMs: 5000 });
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "여호와는 나의 목자시니", isFinal: false }]);
    vi.advanceTimersByTime(5000);
    expect(rec.abortCalls).toBe(1);
    vi.advanceTimersByTime(100);
    expect(factory.instances).toHaveLength(2);
    expect(last().transcript).toBe("여호와는 나의 목자시니");
  });

  it("gives up with an error after too many empty rapid restarts when nothing was spoken", () => {
    const { factory, controller, last } = setup({ maxEmptyRestarts: 3 });
    controller.start();
    for (let i = 0; i < 5; i++) {
      const rec = factory.latest();
      rec.emitEnd();
      vi.advanceTimersByTime(100);
    }
    expect(last().status).toBe("error");
    expect(last().error).toBe("restart-loop");
    expect(factory.instances).toHaveLength(4);
  });

  it("finishes cleanly as stopped (preserving transcript) after silence when speech was already captured", () => {
    const { factory, controller, last } = setup({ maxEmptyRestarts: 2 });
    controller.start();
    const rec1 = factory.latest();
    rec1.emitStart();
    rec1.emitResults([{ transcript: "사랑하는 자여 네 영혼이 잘됨 같이", isFinal: true }]);
    rec1.emitEnd();
    vi.advanceTimersByTime(100);

    // 이후 침묵으로 빈 세션들이 종료됨
    for (let i = 0; i < 3; i++) {
      const rec = factory.latest();
      rec.emitEnd();
      vi.advanceTimersByTime(100);
    }
    expect(last().status).toBe("stopped");
    expect(last().error).toBeNull();
    expect(last().transcript).toBe("사랑하는 자여 네 영혼이 잘됨 같이");
  });

  it("never erases interim speech when Android emits an empty isFinal result on silence", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "하나님이 세상을 이처럼 사랑하사", isFinal: false }]);
    expect(last().transcript).toBe("하나님이 세상을 이처럼 사랑하사");

    // Android Chrome이 침묵 직후 빈 문자열 final을 보내는 케이스
    rec.emitResults([{ transcript: "", isFinal: true }], 0);
    expect(last().transcript).toBe("하나님이 세상을 이처럼 사랑하사");
    expect(last().finalText).toBe("하나님이 세상을 이처럼 사랑하사");
  });

  it("captures earlier finalized slots even when resultIndex skips ahead", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "사랑하는 자여", isFinal: false }], 0);
    // slot 0이 조용히 isFinal=true로 바뀌면서 resultIndex=1로 점프하는 Android 케이스
    rec.emitResults(
      [
        { transcript: "사랑하는 자여 네 영혼이", isFinal: true },
        { transcript: "잘됨 같이", isFinal: false },
      ],
      1,
    );
    expect(last().finalText).toBe("사랑하는 자여 네 영혼이");
    expect(last().interimText).toBe("잘됨 같이");
    expect(last().transcript).toBe("사랑하는 자여 네 영혼이 잘됨 같이");
  });

  it("captures late final result flushed right after manual stop()", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "내게 능력 주시는 자 안에서", isFinal: true }]);
    controller.stop();
    expect(rec.stopCalls).toBe(1);
    expect(last().status).toBe("stopped");
    // rec.stop() 직후 브라우저가 버퍼에 남은 마지막 구절을 flush
    rec.emitResults(
      [
        { transcript: "내게 능력 주시는 자 안에서", isFinal: true },
        { transcript: "내가 모든 것을 할 수 있느니라", isFinal: true },
      ],
      1,
    );
    rec.emitEnd();
    expect(last().status).toBe("stopped");
    expect(last().transcript).toBe("내게 능력 주시는 자 안에서 내가 모든 것을 할 수 있느니라");
  });

  it("reset clears the transcript", () => {
    const { factory, controller, last } = setup();
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([{ transcript: "가나다", isFinal: true }]);
    controller.reset();
    expect(last().transcript).toBe("");
    expect(last().status).toBe("idle");
  });

  it("sets maxAlternatives to 5 on recognition instances", () => {
    const { factory, controller } = setup();
    controller.start();
    expect(factory.latest().maxAlternatives).toBe(5);
  });

  it("picks the alternative with highest phonetic/jamo similarity to referenceText", () => {
    const referenceText =
      "내가 아버지께 구하겠으니 그가 또 다른 보혜사를 너희에게 주사 영원토록 너희와 함께 있게 하리니";
    const { factory, controller, last } = setup({ referenceText });
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([
      {
        transcript: "그가 또 다른 부회사를 너희에게 주사",
        alternatives: [
          "그가 또 다른 부회사를 너희에게 주사",
          "그가 또 다른 보회사를 너희에게 주사",
          "그가 또 다른 보혜사를 너희에게 주사",
          "그가 또",
        ],
        isFinal: true,
      },
    ]);
    expect(last().transcript).toBe("그가 또 다른 보혜사를 너희에게 주사");
  });

  it("prefers connected-speech G2P and number-matching alternatives over wrong-jamo alternatives", () => {
    const { factory, controller, last } = setup({
      referenceText: "내가 그리스도와 함께 십자가에 못 박혔나니 너희의 온전한 십일조를 창고에 들여",
    });
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([
      {
        transcript: "십자가에 못 박연나니",
        alternatives: ["십자가에 못 박연나니", "십자가에 못 바켬나니", "십자가에 못 바켠나니"],
        isFinal: true,
      },
      {
        transcript: "너희의 온전한 12조를",
        alternatives: ["너희의 온전한 12조를", "너희의 온전한 11조를"],
        isFinal: true,
      },
    ]);
    expect(last().transcript).toBe("십자가에 못 바켠나니 너희의 온전한 11조를");
  });

  it("keeps r[0] when referenceText is omitted or when spoken text is unrelated", () => {
    const noHint = setup();
    noHint.controller.start();
    noHint.factory.latest().emitStart();
    noHint.factory.latest().emitResults([
      {
        transcript: "그가 또 다른 부회사를",
        alternatives: ["그가 또 다른 부회사를", "그가 또 다른 보혜사를"],
        isFinal: true,
      },
    ]);
    expect(noHint.last().transcript).toBe("그가 또 다른 부회사를");

    const wrongVerse = setup({
      referenceText: "하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니",
    });
    wrongVerse.controller.start();
    wrongVerse.factory.latest().emitStart();
    wrongVerse.factory.latest().emitResults([
      {
        transcript: "여호와는 나의 목자시니 내게 부족함이",
        alternatives: ["여호와는 나의 목자시니 내게 부족함이", "여호와는"],
        isFinal: true,
      },
    ]);
    expect(wrongVerse.last().transcript).toBe("여호와는 나의 목자시니 내게 부족함이");
  });

  it("updates referenceText hint dynamically via setReferenceText", () => {
    const { factory, controller, last } = setup({
      referenceText: "하나님이 세상을 이처럼 사랑하사",
    });
    controller.setReferenceText("믿음은 바라는 것들의 실상이요 보이지 않는 것들의 증거니");
    controller.start();
    const rec = factory.latest();
    rec.emitStart();
    rec.emitResults([
      {
        transcript: "미드은 바라는 것들의 실상이요",
        alternatives: ["미드은 바라는 것들의 실상이요", "믿음은 바라는 것들의 실상이요"],
        isFinal: true,
      },
    ]);
    expect(last().transcript).toBe("믿음은 바라는 것들의 실상이요");
  });
});

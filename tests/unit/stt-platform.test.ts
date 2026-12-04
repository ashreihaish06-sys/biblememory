import { describe, it, expect } from "vitest";
import { detectPlatform, recommendedMode } from "@/modules/stt/platform";

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const KAKAO =
  "Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.8.0";
const NAVER =
  "Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.6.1)";
const SAMSUNG =
  "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

describe("detectPlatform", () => {
  it("detects Android Chrome", () => {
    const p = detectPlatform(ANDROID_CHROME);
    expect(p).toMatchObject({ isAndroid: true, isChrome: true, isInApp: false, isIOS: false });
  });

  it("flags KakaoTalk and Naver in-app browsers", () => {
    expect(detectPlatform(KAKAO).isInApp).toBe(true);
    expect(detectPlatform(KAKAO).inAppName).toBe("카카오톡");
    expect(detectPlatform(NAVER).isInApp).toBe(true);
  });

  it("does not treat Samsung Internet as Chrome", () => {
    expect(detectPlatform(SAMSUNG).isChrome).toBe(false);
    expect(detectPlatform(SAMSUNG).isSamsung).toBe(true);
  });

  it("detects iOS", () => {
    expect(detectPlatform(IPHONE).isIOS).toBe(true);
  });
});

describe("recommendedMode", () => {
  it("defaults to continuous mode", () => {
    expect(recommendedMode(detectPlatform(ANDROID_CHROME))).toBe("continuous");
  });
  it("uses restart mode on iOS", () => {
    expect(recommendedMode(detectPlatform(IPHONE))).toBe("restart");
  });
});

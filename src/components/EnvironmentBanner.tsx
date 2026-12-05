"use client";

import type { PlatformInfo, SpeechSupport } from "@/modules/stt/platform";
import { AlertIcon } from "./Icons";

interface EnvironmentBannerProps {
  platform: PlatformInfo | null;
  support: SpeechSupport | null;
  supported: boolean;
}

export function EnvironmentBanner({ platform, support, supported }: EnvironmentBannerProps) {
  const openInChrome = () => {
    if (typeof window === "undefined") return;
    const stripped = window.location.href.replace(/^https?:\/\//, "");
    const scheme = window.location.protocol.replace(":", "");
    window.location.href = `intent://${stripped}#Intent;scheme=${scheme};package=com.android.chrome;end`;
  };

  if (!platform?.isInApp && (!support || support.secureContext) && supported) {
    return null;
  }

  return (
    <div className="mb-4 space-y-2.5">
      {platform?.isInApp && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 text-sm text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="flex-1 space-y-2">
              <p className="leading-relaxed">
                <span className="font-bold">{platform.inAppName}</span> 앱 안에서는 음성인식이 끊기거나 작동하지 않을 수 있습니다.{" "}
                <span className="font-semibold">Chrome 브라우저</span>에서 열어주세요.
              </p>
              {platform.isAndroid && (
                <button
                  type="button"
                  onClick={openInChrome}
                  className="rounded-full bg-[#1E4D3B] px-3.5 py-1.5 text-xs font-bold text-white active:scale-[0.98]"
                >
                  Chrome으로 열기
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {support && !support.secureContext && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p className="leading-relaxed">
            HTTPS 보안 주소가 아니어서 마이크를 사용할 수 없습니다. 배포된 <span className="font-semibold">https://</span> 주소로 접속해 주세요.
          </p>
        </div>
      )}

      {!supported && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p className="leading-relaxed">
            현재 브라우저에서는 음성인식(Web Speech API)을 지원하지 않습니다. <span className="font-semibold">Android Chrome</span>에서 이용해 주세요.
          </p>
        </div>
      )}
    </div>
  );
}

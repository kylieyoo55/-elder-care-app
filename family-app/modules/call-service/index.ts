import { requireOptionalNativeModule } from "expo-modules-core";

interface CallServiceNativeModule {
  start(): boolean;
  stop(): void;
}

// 이 모듈이 없는 이전 APK에서도 앱이 죽지 않도록 optional로 불러온다
const native = requireOptionalNativeModule<CallServiceNativeModule>("CallService");

/** 화면이 꺼져도 통화(마이크)가 유지되도록 포그라운드 서비스를 시작한다. */
export function startCallService(): boolean {
  return native?.start() ?? false;
}

export function stopCallService(): void {
  native?.stop();
}

// Turns a Supabase Auth error into a Thai message the user can act on, plus a
// flag saying whether trying again is worthwhile. Login used to show "wrong
// username or password" for EVERY failure (429 rate limit, 504, offline), so
// staff who were merely throttled or briefly offline thought they had forgotten
// their password.

export type AuthErrorKind =
  | "invalid_credentials"
  | "rate_limited"
  | "network"
  | "server"
  | "email_not_confirmed"
  | "banned"
  | "other";

export interface ClassifiedAuthError {
  kind: AuthErrorKind;
  message: string;
  /** Transient failure — an automatic retry has a real chance of succeeding. */
  retryable: boolean;
}

interface AuthErrorLike {
  message?: string;
  status?: number;
  code?: string;
  name?: string;
}

export function classifyAuthError(err: AuthErrorLike): ClassifiedAuthError {
  const status = typeof err.status === "number" ? err.status : undefined;
  const code = err.code ?? "";
  const msg = err.message ?? "";

  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || status === 429) {
    return {
      kind: "rate_limited",
      message: "มีการพยายามเข้าสู่ระบบมากเกินไปในช่วงนี้ กรุณารอประมาณ 1–2 นาทีแล้วลองใหม่อีกครั้ง",
      retryable: false,
    };
  }

  if (code === "email_not_confirmed" || /email not confirmed/i.test(msg)) {
    return { kind: "email_not_confirmed", message: "บัญชีนี้ยังไม่ได้ยืนยันอีเมล กรุณาติดต่อผู้ดูแลระบบ", retryable: false };
  }

  if (code === "user_banned" || /banned/i.test(msg)) {
    return { kind: "banned", message: "บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ", retryable: false };
  }

  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) {
    return {
      kind: "invalid_credentials",
      message: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง",
      retryable: false,
    };
  }

  // Server-side trouble: 5xx (incl. the 504 gateway timeout Supabase answers
  // under burst load) or a non-JSON body that supabase-js reports as unknown.
  if (status !== undefined && status >= 500) {
    return {
      kind: "server",
      message: "เซิร์ฟเวอร์ตอบสนองช้าหรือขัดข้องชั่วคราว ไม่ใช่รหัสผ่านผิด กรุณาลองใหม่อีกครั้งในอีกสักครู่",
      retryable: true,
    };
  }

  // No HTTP status at all = the request never completed (offline, DNS, blocked).
  if (
    err.name === "AuthRetryableFetchError" ||
    status === 0 ||
    (status === undefined && /fetch|network|failed to|timeout|timed out/i.test(msg))
  ) {
    return {
      kind: "network",
      message: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง (ไม่ใช่รหัสผ่านผิด)",
      retryable: true,
    };
  }

  return {
    kind: "other",
    message: `เข้าสู่ระบบไม่สำเร็จ${msg ? ` (${msg})` : ""} กรุณาลองใหม่อีกครั้ง`,
    retryable: false,
  };
}

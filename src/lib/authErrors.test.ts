import { describe, it, expect } from "vitest";
import { classifyAuthError } from "./authErrors";

describe("classifyAuthError", () => {
  it("wrong password is invalid_credentials and not retried", () => {
    const r = classifyAuthError({ code: "invalid_credentials", status: 400, message: "Invalid login credentials" });
    expect(r.kind).toBe("invalid_credentials");
    expect(r.retryable).toBe(false);
  });

  it("recognises invalid credentials from the message alone (older GoTrue)", () => {
    expect(classifyAuthError({ message: "Invalid login credentials" }).kind).toBe("invalid_credentials");
  });

  it("429 is rate_limited and must not say the password is wrong", () => {
    const r = classifyAuthError({ status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" });
    expect(r.kind).toBe("rate_limited");
    expect(r.retryable).toBe(false);
    expect(r.message).not.toContain("รหัสผ่านไม่ถูกต้อง");
  });

  it("504 gateway timeout is a retryable server error", () => {
    const r = classifyAuthError({ status: 504, message: "upstream request timeout" });
    expect(r.kind).toBe("server");
    expect(r.retryable).toBe(true);
  });

  it("fetch failure (no status) is a retryable network error", () => {
    expect(classifyAuthError({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" })).toMatchObject({
      kind: "network",
      retryable: true,
    });
    expect(classifyAuthError({ message: "NetworkError when attempting to fetch resource." }).kind).toBe("network");
  });

  it("banned and unconfirmed users get their own message", () => {
    expect(classifyAuthError({ code: "user_banned", status: 400, message: "User is banned" }).kind).toBe("banned");
    expect(classifyAuthError({ code: "email_not_confirmed", status: 400, message: "Email not confirmed" }).kind).toBe(
      "email_not_confirmed",
    );
  });

  it("unknown errors fall back to other and include the raw reason", () => {
    const r = classifyAuthError({ status: 400, message: "weird" });
    expect(r.kind).toBe("other");
    expect(r.message).toContain("weird");
  });
});

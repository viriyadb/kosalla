import { describe, it, expect } from "vitest";
import { generateCaptchaCode, renderCaptchaImage } from "./captcha";

describe("lib/captcha generateCaptchaCode", () => {
  it("always returns 6 chars with a digit, a lowercase and an uppercase letter, never ambiguous chars", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCaptchaCode();
      expect(code).toHaveLength(6);
      expect(code).toMatch(/[0-9]/);
      expect(code).toMatch(/[a-z]/);
      expect(code).toMatch(/[A-Z]/);
      expect(code).not.toMatch(/[01lIO]/);
    }
  });
});

describe("lib/captcha renderCaptchaImage", () => {
  it("returns a string without throwing even when canvas is unavailable (jsdom)", () => {
    expect(typeof renderCaptchaImage("Ab3def")).toBe("string");
  });
});

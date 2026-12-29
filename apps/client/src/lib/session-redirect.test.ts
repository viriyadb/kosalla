import { describe, expect, it } from "vitest";
import { INACTIVE_NOTICE, loginNotice, sessionRedirect } from "./session-redirect";

describe("sessionRedirect (revisi T15)", () => {
  it("sends an inactive account to login with a reason", () => {
    expect(sessionRedirect(401, { code: "account_inactive" }, "/portal")).toBe("/login?reason=inactive");
  });

  it("keeps the normal login redirect otherwise", () => {
    expect(sessionRedirect(401, { message: "Sesi Anda sudah berakhir." }, "/portal")).toBe("/login?next=%2Fportal");
    expect(sessionRedirect(500, null, "/portal")).toBe("/login?next=%2Fportal");
  });
});

describe("loginNotice (revisi T15)", () => {
  it("explains a deactivated account", () => {
    expect(loginNotice("inactive")).toBe(INACTIVE_NOTICE);
    expect(INACTIVE_NOTICE).toBe("Akun Anda sudah dinonaktifkan. Hubungi admin perusahaan Anda atau tim Viriya jika ini keliru.");
  });

  it("shows nothing for other reasons", () => {
    expect(loginNotice(null)).toBeNull();
    expect(loginNotice("lain")).toBeNull();
  });
});

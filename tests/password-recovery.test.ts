import { RECOVERY_REDIRECT_SCRIPT, isPasswordRecoveryRedirect, passwordRecoveryPath, pathAfterAuthCallback } from "@/lib/auth/recovery";

describe("password recovery routing", () => {
  it("sends a recovery hash on any other page to the reset form", () => {
    const search = "";
    const hash = "#access_token=token&type=recovery";

    expect(isPasswordRecoveryRedirect("/hot-topics", search, hash)).toBe(true);
    expect(passwordRecoveryPath(search, hash)).toBe("/reset-password#access_token=token&type=recovery");
  });

  it("keeps a recovery link that is already on the reset page", () => {
    expect(isPasswordRecoveryRedirect("/reset-password", "?type=recovery", "")).toBe(false);
  });

  it("ignores ordinary dashboard urls", () => {
    expect(isPasswordRecoveryRedirect("/pe-delivery", "", "")).toBe(false);
    expect(isPasswordRecoveryRedirect("/login", "?next=%2Fhot-topics", "")).toBe(false);
  });

  it("opens the reset page after a recovery auth callback", () => {
    expect(pathAfterAuthCallback("recovery", "/hot-topics")).toBe("/reset-password");
    expect(pathAfterAuthCallback(null, "/pe-delivery")).toBe("/pe-delivery");
    expect(pathAfterAuthCallback(null, "https://evil.example")).toBe("/hot-topics");
  });

  it("embeds the same redirect check in the page script", () => {
    expect(RECOVERY_REDIRECT_SCRIPT).toContain('type==="recovery"');
    expect(RECOVERY_REDIRECT_SCRIPT).toContain('window.location.replace("/reset-password"+search+hash)');
    expect(RECOVERY_REDIRECT_SCRIPT).toContain('path==="/reset-password"');
  });
});

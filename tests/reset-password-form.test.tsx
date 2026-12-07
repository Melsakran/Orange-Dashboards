import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResetPasswordForm } from "@/app/reset-password/reset-password-form";

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth }),
}));

vi.mock("@/lib/supabase/env", () => ({
  hasSupabasePublicEnv: () => true,
}));

describe("reset password form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/reset-password");
    auth.getSession.mockResolvedValue({ data: { session: null } });
    auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    auth.updateUser.mockResolvedValue({ error: null });
    auth.verifyOtp.mockResolvedValue({ error: null });
  });

  it("rejects a visit that has no recovery session", async () => {
    render(<ResetPasswordForm />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/invalid or has expired/i);
  });

  it("saves a matching password after the recovery session starts", async () => {
    auth.onAuthStateChange.mockImplementation((callback: (event: string, session: object | null) => void) => {
      callback("PASSWORD_RECOVERY", { user: { id: "user" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    const user = userEvent.setup();
    render(<ResetPasswordForm />);

    await user.type(screen.getByLabelText("New password"), "new-secret");
    await user.type(screen.getByLabelText("Confirm password"), "different");
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match.");
    expect(auth.updateUser).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Confirm password"));
    await user.type(screen.getByLabelText("Confirm password"), "new-secret");
    await user.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: "new-secret" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Your password has been updated.");
    expect(screen.getByRole("link", { name: "Continue to the dashboard" })).toHaveAttribute("href", "/hot-topics");
  });

  it("verifies a token hash from the reset link", async () => {
    window.history.replaceState(null, "", "/reset-password?token_hash=abc&type=recovery");
    render(<ResetPasswordForm />);

    await waitFor(() => expect(auth.verifyOtp).toHaveBeenCalledWith({
      token_hash: "abc",
      type: "recovery",
    }));
    expect(await screen.findByLabelText("New password")).toBeInTheDocument();
  });
});

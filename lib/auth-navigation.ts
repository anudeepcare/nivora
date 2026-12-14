/** UI route policy only. Every private API independently verifies the user. */
export function authDestination(
  pathname: string,
  signedIn: boolean,
  recovering = false,
): string | null {
  if (!signedIn) return pathname === "/login" ? null : "/login";
  if (recovering && pathname !== "/reset-password") return "/reset-password";
  return pathname === "/login" ? "/overview" : null;
}
export function authErrorMessage(code: string | null) {
  return code === "cancelled"
    ? "Sign-in was cancelled. You can try again or use email."
    : code === "browser"
      ? "This link opened in a different browser or your sign-in expired. For Google, continue with Google again here. If you confirmed your email, sign in with your password."
      : code === "callback"
        ? "This link expired or could not be verified. Try Google again or sign in with your email. For a password reset, request a new link."
        : "";
}

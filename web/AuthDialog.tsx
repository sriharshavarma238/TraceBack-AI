import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Eye, EyeOff, X } from "lucide-react";
import type { Auth } from "firebase/auth";

type Mode = "signin" | "register" | "reset";
type Props = {
  auth: Auth;
  sdk: typeof import("firebase/auth");
  onClose: () => void;
  onSuccess: () => void;
};
const messages: Record<string, string> = {
  "auth/invalid-email": "Enter a valid email address.",
  "auth/invalid-credential": "The email or password is incorrect.",
  "auth/wrong-password": "The email or password is incorrect.",
  "auth/user-not-found": "The email or password is incorrect.",
  "auth/email-already-in-use":
    "This email already has an account. Sign in or reset your password.",
  "auth/weak-password": "Choose a stronger password.",
  "auth/too-many-requests":
    "Too many attempts. Give it a moment and try again.",
  "auth/network-request-failed":
    "Check your internet connection and try again.",
  "auth/popup-blocked":
    "Your browser blocked the Google window. Allow pop-ups for this site or sign in with email.",
  "auth/operation-not-allowed":
    "This sign-in method is unavailable. Try another method.",
  "auth/unauthorized-domain":
    "Google sign-in is unavailable on this hostname. Try signing in with email.",
  "auth/account-exists-with-different-credential":
    "Sign in using the method you originally used for this email.",
};
const resetSent =
  "If an account exists for this email, you’ll receive a password reset link.";
function GoogleIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
      <path
        fill="#4285F4"
        d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.42h11a9.4 9.4 0 0 1-4.08 6.17v5.13h6.61c3.86-3.55 6.08-8.78 6.08-14.8Z"
      />
      <path
        fill="#34A853"
        d="M24 44c5.51 0 10.13-1.83 13.51-4.96l-6.61-5.13c-1.83 1.22-4.17 1.95-6.9 1.95-5.33 0-9.85-3.6-11.47-8.45H5.7v5.3A20 20 0 0 0 24 44Z"
      />
      <path
        fill="#FBBC05"
        d="M12.53 27.41A12 12 0 0 1 11.9 24c0-1.18.21-2.32.62-3.41v-5.3H5.7a20 20 0 0 0 0 17.42l6.83-5.3Z"
      />
      <path
        fill="#EA4335"
        d="M24 12.14c3 0 5.67 1.03 7.79 3.05l5.84-5.84A19.22 19.22 0 0 0 24 4a20 20 0 0 0-18.3 11.29l6.83 5.3c1.62-4.85 6.14-8.45 11.47-8.45Z"
      />
    </svg>
  );
}
export function AuthDialog({ auth, sdk, onClose, onSuccess }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const googleButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const submitting = useRef(false);
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    const element = dialog.current;
    const focused = document.activeElement;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    emailInput.current?.focus();
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      if (focused instanceof HTMLElement && focused.isConnected)
        focused.focus();
    };
  }, []);
  useEffect(() => {
    emailInput.current?.focus();
  }, [mode]);
  useLayoutEffect(() => {
    if (busy || !dialog.current?.open || !returnFocus.current) return;
    const target = returnFocus.current;
    returnFocus.current = null;
    if (!dialog.current.contains(document.activeElement)) {
      if (target.isConnected) target.focus();
      else emailInput.current?.focus();
    }
  }, [busy]);

  function change(next: Mode) {
    setMode(next);
    setError("");
    setStatus("");
    setVisible(false);
  }
  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (submitting.current) return;
    const trigger = event
      ? (event.nativeEvent as SubmitEvent).submitter
      : googleButton.current;
    returnFocus.current =
      trigger instanceof HTMLElement ? trigger : emailInput.current;
    const fields = event ? new FormData(event.currentTarget) : null;
    submitting.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (fields && mode === "reset") {
        await sdk.sendPasswordResetEmail(auth, email.trim());
        setStatus(resetSent);
        return;
      }
      if (fields && mode === "register") {
        const { user } = await sdk.createUserWithEmailAndPassword(
          auth,
          email.trim(),
          String(fields.get("password")),
        );
        try {
          await sdk.sendEmailVerification(user);
        } finally {
          await sdk.signOut(auth);
        }
        change("signin");
        setStatus("Check your inbox to verify your email, then sign in.");
        return;
      }
      const { user } = fields
        ? await sdk.signInWithEmailAndPassword(
            auth,
            email.trim(),
            String(fields.get("password")),
          )
        : await sdk.signInWithPopup(auth, new sdk.GoogleAuthProvider());
      if (!user.emailVerified) {
        await sdk.signOut(auth);
        setError("Verify your email before signing in.");
        return;
      }
      onSuccess();
    } catch (cause) {
      const code =
        typeof cause === "object" && cause && "code" in cause
          ? String(cause.code)
          : "";
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        setStatus("Google sign-in was canceled. You can try again.");
      } else if (mode === "reset" && code === "auth/user-not-found") {
        setStatus(resetSent);
      } else
        setError(
          messages[code] ??
            "Authentication could not be completed. Please try again.",
        );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const title =
    mode === "signin"
      ? "Welcome back"
      : mode === "register"
        ? "Create your account"
        : "Reset your password";
  return (
    <dialog
      ref={dialog}
      className="auth-dialog"
      aria-labelledby="auth-title"
      aria-describedby="auth-intro"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section className="auth-card">
        <div className="auth-header">
          <div className="auth-brand">
            <img src="/mark.svg" alt="" />
            <strong>TraceBack AI</strong>
          </div>
          <button
            type="button"
            className="auth-icon"
            aria-label="Close authentication"
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        <h2 id="auth-title">{title}</h2>
        <p id="auth-intro">
          {mode === "reset"
            ? "Get a secure reset link by email."
            : mode === "register"
              ? "Create an account to report and recover items on campus."
              : "Sign in to manage your campus reports and recoveries."}
        </p>
        {mode !== "reset" && (
          <>
            <button
              type="button"
              className="ghost auth-google"
              ref={googleButton}
              aria-disabled={busy}
              onClick={() => void submit()}
            >
              <GoogleIcon /> Continue with Google
            </button>
            <div className="auth-divider">or use your email</div>
          </>
        )}
        <form
          key={mode}
          className="auth-form"
          onSubmit={(event) => void submit(event)}
          aria-busy={busy}
        >
          <label>
            Email
            <input
              ref={emailInput}
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {mode !== "reset" && (
            <div className="auth-password">
              <label>
                Password
                <input
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  minLength={6}
                  required
                />
              </label>
              <button
                type="button"
                className="auth-icon"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          )}
          {mode === "signin" && (
            <button
              type="button"
              className="auth-link auth-forgot"
              disabled={busy}
              onClick={() => change("reset")}
            >
              Forgot password?
            </button>
          )}
          <div role="alert">
            {error && <p className="feedback error">{error}</p>}
          </div>
          <div role="status">
            {(busy || status) && (
              <p className="feedback">{busy ? "Working…" : status}</p>
            )}
          </div>
          <button
            type="submit"
            className="primary auth-submit"
            aria-disabled={busy}
          >
            {mode === "signin"
              ? "Sign in"
              : mode === "register"
                ? "Create account"
                : "Send reset link"}
          </button>
        </form>
        <p className="auth-switch">
          {mode === "signin"
            ? "New to TraceBack AI? "
            : mode === "register"
              ? "Already have an account? "
              : ""}
          <button
            type="button"
            className="auth-link"
            disabled={busy}
            onClick={() => change(mode === "signin" ? "register" : "signin")}
          >
            {mode === "signin" ? "Create an account" : "Back to sign in"}
          </button>
        </p>
      </section>
    </dialog>
  );
}

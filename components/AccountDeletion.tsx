"use client";
import { useState } from "react";
import { api, ApiError } from "@/lib/client";

type Status = { days: number } & (
  | { pending: true; reference: string }
  | { pending: false; email: string; confirmation: string }
);

export default function AccountDeletion({ owner }: { owner: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);

  async function check(submit = false) {
    if (busy) return;
    setMessage("");
    setBusy(true);
    setConfirm(false);
    try {
      const data = await api<Status>(
        "account-deletion",
        submit && status && !status.pending
          ? { action: "request-deletion", confirmation: status.confirmation }
          : undefined,
        undefined,
        owner,
      );
      if (!data.days || (submit && !data.pending)) throw Error();
      setStatus(data);
    } catch (error) {
      setStatus(null);
      setMessage(
        error instanceof ApiError
          ? error.message
          : "Couldn’t check your deletion request. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="settings-password-change"
      onToggle={(e) => {
        setConfirm(false);
        if (e.currentTarget.open) void check();
      }}
    >
      <summary>Delete account</summary>
      <div className="password-form" aria-live="polite">
        {busy ? (
          <p>Checking request…</p>
        ) : message ? (
          <>
            <p>{message}</p>
            <button
              type="button"
              className="button"
              onClick={() => void check()}
            >
              Try again
            </button>
          </>
        ) : (
          status &&
          (status.pending ? (
            <>
              <strong>Deletion requested</strong>
              <p>
                We’ll email you when deletion is complete, within {status.days}{" "}
                {status.days === 1 ? "day" : "days"} of your request. Your
                account is still active.
              </p>
              <p>Reference {status.reference.slice(0, 8)}</p>
            </>
          ) : (
            <>
              <p>
                Deletion permanently removes the account for{" "}
                <strong>{status.email}</strong> and its data across web and iOS,
                except records we must legally retain. Cancel any paid
                subscription separately.
              </p>
              <p>
                We process requests manually within {status.days}{" "}
                {status.days === 1 ? "day" : "days"} and email you when
                complete.
              </p>
              {confirm ? (
                <>
                  <strong>Request permanent deletion?</strong>
                  <button
                    type="button"
                    className="button"
                    onClick={() => setConfirm(false)}
                  >
                    Keep account
                  </button>
                  <button
                    type="button"
                    className="button"
                    onClick={() => void check(true)}
                  >
                    Confirm deletion request
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="button"
                  onClick={() => setConfirm(true)}
                >
                  Request account deletion
                </button>
              )}
            </>
          ))
        )}
      </div>
    </details>
  );
}

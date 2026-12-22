"use client";
import { useState } from "react";
import type { Book } from "@/lib/report30";
export default function ReportButton({
  make,
  label,
}: {
  make: () => Book;
  label: string;
}) {
  const [busy, set] = useState(false),
    [problem, error] = useState(false);
  async function run() {
    if (busy) return;
    set(true);
    error(false);
    try {
      const book = make();
      const { renderBook } = await import("@/lib/pdf30");
      const data = await renderBook(book);
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(data)], { type: "application/pdf" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download =
        "AURYN-" +
        book.name.replace(/[^a-z0-9_-]/gi, "-") +
        "-" +
        book.date.slice(0, 10) +
        ".pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      error(true);
    } finally {
      set(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="button"
        style={{ minHeight: 44 }}
        disabled={busy}
        onClick={run}
      >
        {busy ? "Preparing PDF…" : label}
      </button>
      {problem && (
        <span role="alert">
          Couldn’t create the report. Retry after reconnecting.
        </span>
      )}
    </>
  );
}

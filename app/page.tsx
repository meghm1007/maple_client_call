"use client";

import { useState } from "react";
import type { FollowUpPackage } from "@/lib/schema";
import type { CoverageReport } from "@/lib/coverage";
import Results from "./components/Results";

interface ProcessResult {
  pkg: FollowUpPackage;
  coverage: CoverageReport;
}

export default function Home() {
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/process", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          notes,
          today: new Date().toISOString().slice(0, 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status}).`);
        return;
      }
      setResult(data as ProcessResult);
    } catch {
      setError("Network error. Is the server running?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-10">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Client call follow-up</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Paste raw call notes. Nothing gets dropped &mdash; every detail is
            tracked and coverage is verified.
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Paste raw call notes here…"
            rows={10}
            className="w-full resize-y rounded-lg border border-zinc-300 bg-white p-3 text-sm focus:border-zinc-500 focus:outline-none"
          />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={run}
              disabled={loading || !notes.trim()}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading ? "Processing…" : "Process notes"}
            </button>
            {loading && (
              <span className="text-sm text-zinc-500">
                Calling Claude &amp; checking coverage…
              </span>
            )}
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {result && <Results pkg={result.pkg} coverage={result.coverage} />}
      </main>
    </div>
  );
}

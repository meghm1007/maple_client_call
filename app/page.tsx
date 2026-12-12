"use client";

import { useCallback, useEffect, useState } from "react";
import type { FollowUpPackage } from "@/lib/schema";
import type { CoverageReport } from "@/lib/coverage";
import Results from "./components/Results";
import CallList, { type CallSummary } from "./components/CallList";

interface Loaded {
  pkg: FollowUpPackage;
  coverage: CoverageReport;
}

export default function Home() {
  const [calls, setCalls] = useState<CallSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const refreshList = useCallback(async () => {
    try {
      const res = await fetch("/api/calls");
      const data = await res.json();
      if (res.ok) setCalls(data.calls ?? []);
    } catch {
      // list is best-effort; the main flow still works without it
    }
  }, []);

  useEffect(() => {
    refreshList();
  }, [refreshList]);

  function newCall() {
    setSelectedId(null);
    setLoaded(null);
    setError(null);
    setNotes("");
  }

  async function openCall(id: string) {
    setSelectedId(id);
    setLoaded(null);
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/calls/${id}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load call.");
        return;
      }
      const call = data.call;
      if (call.status !== "processed" || !data.effective || !call.coverage) {
        setError(
          call.status === "error"
            ? `This call failed to process: ${call.error ?? "unknown error"}`
            : "This call hasn't been processed yet.",
        );
        return;
      }
      setLoaded({ pkg: data.effective, coverage: call.coverage });
    } catch {
      setError("Network error loading call.");
    } finally {
      setLoading(false);
    }
  }

  async function run() {
    setLoading(true);
    setError(null);
    setLoaded(null);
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
        await refreshList();
        return;
      }
      setLoaded({ pkg: data.pkg, coverage: data.coverage });
      setSelectedId(data.id ?? null);
      setNotes("");
      await refreshList();
    } catch {
      setError("Network error. Is the server running?");
    } finally {
      setLoading(false);
    }
  }

  const showPasteBox = selectedId === null;

  return (
    <div className="min-h-screen bg-zinc-50">
      <main className="mx-auto flex max-w-5xl gap-6 px-5 py-10">
        <CallList
          calls={calls}
          selectedId={selectedId}
          onSelect={openCall}
          onNew={newCall}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <header>
            <h1 className="text-2xl font-bold tracking-tight">
              Client call follow-up
            </h1>
            <p className="mt-1 text-sm text-zinc-600">
              Paste raw call notes. Nothing gets dropped &mdash; every detail is
              tracked and coverage is verified.
            </p>
          </header>

          {showPasteBox && (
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
          )}

          {loading && !showPasteBox && (
            <p className="text-sm text-zinc-500">Loading…</p>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {loaded && <Results pkg={loaded.pkg} coverage={loaded.coverage} />}
        </div>
      </main>
    </div>
  );
}

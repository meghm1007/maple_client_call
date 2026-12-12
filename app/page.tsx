"use client";

import { useCallback, useEffect, useState } from "react";
import type { FollowUpPackage } from "@/lib/schema";
import type { CoverageReport } from "@/lib/coverage";
import type { CallRow } from "@/lib/calls";
import EditableResults from "./components/EditableResults";
import CallList, { type CallSummary } from "./components/CallList";

interface LoadedCall {
  id: string;
  source: "manual" | "fathom";
  status: "pending" | "processed" | "error";
  error: string | null;
  rawNotes: string;
  pkg: FollowUpPackage;
  coverage: CoverageReport;
  hasOriginal: boolean;
}

const sourceBadge: Record<string, string> = {
  fathom: "bg-violet-100 text-violet-800",
  manual: "bg-zinc-200 text-zinc-700",
};

export default function Home() {
  const [calls, setCalls] = useState<CallSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<LoadedCall | null>(null);
  const [reprocessing, setReprocessing] = useState(false);

  const refreshList = useCallback(async () => {
    try {
      const res = await fetch("/api/calls");
      const data = await res.json();
      if (res.ok) setCalls(data.calls ?? []);
    } catch {
      // best-effort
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

  const loadCall = useCallback(async (id: string) => {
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
      const call: CallRow = data.call;
      if (call.status !== "processed" || !data.effective || !call.coverage) {
        setLoaded({
          id: call.id,
          source: call.source,
          status: call.status,
          error: call.error,
          rawNotes: call.raw_notes,
          // placeholders; the non-processed branch renders a reprocess prompt
          pkg: data.effective ?? (call.package as FollowUpPackage),
          coverage: call.coverage as CoverageReport,
          hasOriginal: !!call.package,
        });
        return;
      }
      setLoaded({
        id: call.id,
        source: call.source,
        status: call.status,
        error: call.error,
        rawNotes: call.raw_notes,
        pkg: data.effective,
        coverage: call.coverage,
        hasOriginal: !!call.package && !!call.edited_package,
      });
    } catch {
      setError("Network error loading call.");
    } finally {
      setLoading(false);
    }
  }, []);

  function openCall(id: string) {
    setSelectedId(id);
    loadCall(id);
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
      setNotes("");
      setSelectedId(data.id);
      await refreshList();
      await loadCall(data.id);
    } catch {
      setError("Network error. Is the server running?");
    } finally {
      setLoading(false);
    }
  }

  async function reprocess() {
    if (!loaded) return;
    if (
      loaded.status === "processed" &&
      loaded.hasOriginal &&
      !confirm("Reprocessing regenerates the package and discards your edits. Continue?")
    ) {
      return;
    }
    setReprocessing(true);
    setError(null);
    try {
      const res = await fetch(`/api/calls/${loaded.id}/reprocess`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Reprocess failed.");
      }
      await refreshList();
      await loadCall(loaded.id);
    } catch {
      setError("Network error reprocessing.");
    } finally {
      setReprocessing(false);
    }
  }

  const showPasteBox = selectedId === null;

  return (
    <div className="min-h-screen bg-zinc-50">
      <main className="mx-auto flex max-w-6xl gap-6 px-5 py-10">
        <CallList
          calls={calls}
          selectedId={selectedId}
          onSelect={openCall}
          onNew={newCall}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <header className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                Client call follow-up
              </h1>
              <p className="mt-1 text-sm text-zinc-600">
                Nothing gets dropped &mdash; every detail is tracked and coverage
                is verified. Emails stay drafts; nothing is ever sent.
              </p>
            </div>
            {loaded && (
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${sourceBadge[loaded.source]}`}
              >
                {loaded.source === "fathom" ? "From Fathom" : "Pasted manually"}
              </span>
            )}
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

          {/* Non-processed call: show status + reprocess */}
          {loaded && loaded.status !== "processed" && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
              <p className="font-medium text-amber-900">
                {loaded.status === "pending"
                  ? "This call hasn't finished processing."
                  : `Processing failed: ${loaded.error ?? "unknown error"}`}
              </p>
              <button
                type="button"
                onClick={reprocess}
                disabled={reprocessing}
                className="mt-2 rounded bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-40"
              >
                {reprocessing ? "Reprocessing…" : "Reprocess now"}
              </button>
            </div>
          )}

          {/* Processed call: editable package + live coverage */}
          {loaded && loaded.status === "processed" && loaded.pkg && loaded.coverage && (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={reprocess}
                  disabled={reprocessing}
                  className="rounded border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                >
                  {reprocessing ? "Reprocessing…" : "Reprocess from transcript"}
                </button>
              </div>
              <EditableResults
                key={loaded.id}
                callId={loaded.id}
                rawNotes={loaded.rawNotes}
                initialPkg={loaded.pkg}
                initialCoverage={loaded.coverage}
                hasOriginal={loaded.hasOriginal}
                onSaved={refreshList}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}

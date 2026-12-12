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
      if (!res.ok) setError(data.error ?? "Reprocess failed.");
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
    <div className="min-h-screen">
      <main className="mx-auto flex max-w-6xl gap-10 px-6 py-12">
        <CallList
          calls={calls}
          selectedId={selectedId}
          onSelect={openCall}
          onNew={newCall}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-8">
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1 className="display text-4xl leading-tight">
                Client call follow-up
              </h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
                Nothing gets dropped. Every detail is tracked and coverage is
                verified. Emails stay drafts &mdash; nothing is ever sent.
              </p>
            </div>
            {loaded && (
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-medium uppercase tracking-wide ${
                  loaded.source === "fathom"
                    ? "bg-[#E3EAE4] text-[#1C2B26]"
                    : "bg-[#EAE7DF] text-[#6b665c]"
                }`}
              >
                {loaded.source === "fathom" ? "From Fathom" : "Pasted manually"}
              </span>
            )}
          </header>

          {showPasteBox && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="label">Call notes</span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Paste raw call notes here…"
                  rows={12}
                  className="notes-box w-full resize-y focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={run}
                  disabled={loading || !notes.trim()}
                  className="btn btn-primary"
                >
                  {loading ? "Processing" : "Process notes"}
                </button>
                {loading && (
                  <span className="text-sm text-muted">
                    Calling Claude &amp; checking coverage…
                  </span>
                )}
              </div>
            </section>
          )}

          {loading && !showPasteBox && (
            <p className="text-sm text-muted">Loading…</p>
          )}

          {error && (
            <div className="rounded-xl border border-[#E6C4B8] bg-[#F7E8E2] p-4 text-sm text-[#8a2f12]">
              {error}
            </div>
          )}

          {loaded && loaded.status !== "processed" && (
            <div className="card">
              <span className="label text-[#6b5a1f]">
                {loaded.status === "pending" ? "Still processing" : "Processing failed"}
              </span>
              <p className="mt-2 text-sm text-foreground">
                {loaded.status === "pending"
                  ? "This call hasn't finished processing."
                  : loaded.error ?? "Unknown error."}
              </p>
              <button
                type="button"
                onClick={reprocess}
                disabled={reprocessing}
                className="btn btn-primary mt-3"
              >
                {reprocessing ? "Reprocessing" : "Reprocess now"}
              </button>
            </div>
          )}

          {loaded && loaded.status === "processed" && loaded.pkg && loaded.coverage && (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={reprocess}
                  disabled={reprocessing}
                  className="btn btn-secondary"
                >
                  {reprocessing ? "Reprocessing" : "Reprocess from transcript"}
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

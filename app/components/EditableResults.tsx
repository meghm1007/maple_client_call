"use client";

import { useEffect, useRef, useState } from "react";
import type { FollowUpPackage } from "@/lib/schema";
import { computeCoverage, type CoverageReport } from "@/lib/coverage";
import CopyButton from "./CopyButton";
import CoverageView from "./CoverageView";

// Editable view of a processed call. Nelson edits any field; coverage
// recomputes live in the browser (same pure computeCoverage the server uses)
// so he sees immediately if an edit dropped something. Edits persist to the DB.
// The email is always a draft — there is no send action anywhere.

const certaintyColor: Record<string, string> = {
  confirmed: "bg-green-100 text-green-800",
  tentative: "bg-amber-100 text-amber-800",
  unknown: "bg-zinc-200 text-zinc-700",
};

// A contenteditable-free inline text input that grows; plain + predictable.
function Field({
  value,
  onChange,
  className = "",
  multiline = false,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  multiline?: boolean;
  placeholder?: string;
}) {
  const base =
    "w-full rounded border border-transparent bg-transparent px-1 py-0.5 hover:border-zinc-200 focus:border-zinc-400 focus:bg-white focus:outline-none";
  if (multiline) {
    return (
      <textarea
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        rows={Math.max(2, value.split("\n").length)}
        className={`${base} resize-y ${className}`}
      />
    );
  }
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${base} ${className}`}
    />
  );
}

function Quote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="mt-0.5 flex items-start gap-1 text-xs italic text-zinc-400">
      <span aria-hidden>&ldquo;</span>
      <Field value={value} onChange={onChange} multiline className="text-xs italic" />
      <span aria-hidden>&rdquo;</span>
    </div>
  );
}

function emailToText(pkg: FollowUpPackage): string {
  const e = pkg.follow_up_email;
  return [
    `To: ${e.to.join(", ")}`,
    e.cc.length ? `Cc: ${e.cc.join(", ")}` : null,
    `Subject: ${e.subject}`,
    "",
    e.body,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export default function EditableResults({
  callId,
  rawNotes,
  initialPkg,
  initialCoverage,
  hasOriginal,
  onSaved,
}: {
  callId: string;
  rawNotes: string;
  initialPkg: FollowUpPackage;
  initialCoverage: CoverageReport;
  hasOriginal: boolean; // an original package exists to revert to
  onSaved?: () => void;
}) {
  const [pkg, setPkg] = useState<FollowUpPackage>(initialPkg);
  const [coverage, setCoverage] = useState<CoverageReport>(initialCoverage);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Reset when a different call is loaded.
  useEffect(() => {
    setPkg(initialPkg);
    setCoverage(initialCoverage);
    setDirty(false);
    setSaveMsg(null);
  }, [callId, initialPkg, initialCoverage]);

  // Recompute coverage live on every edit — pure string math, no debounce.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setCoverage(computeCoverage(rawNotes, pkg));
  }, [pkg, rawNotes]);

  // Immutable update helper.
  function update(mutate: (draft: FollowUpPackage) => void) {
    setPkg((prev) => {
      const next = structuredClone(prev);
      mutate(next);
      return next;
    });
    setDirty(true);
    setSaveMsg(null);
  }

  async function save() {
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await fetch(`/api/calls/${callId}/edits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ edited: pkg }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveMsg(data.error ?? "Save failed.");
        return;
      }
      setCoverage(data.coverage);
      setDirty(false);
      setSaveMsg("Saved");
      onSaved?.();
    } catch {
      setSaveMsg("Network error saving edits.");
    } finally {
      setSaving(false);
    }
  }

  async function revert() {
    if (!confirm("Discard your edits and restore the original model output?")) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/calls/${callId}/edits`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setSaveMsg(data.error ?? "Revert failed.");
        return;
      }
      setPkg(data.pkg);
      setCoverage(data.coverage);
      setDirty(false);
      setSaveMsg("Reverted to original");
      onSaved?.();
    } catch {
      setSaveMsg("Network error reverting.");
    } finally {
      setSaving(false);
    }
  }

  const m = pkg.meeting;

  return (
    <div className="flex flex-col gap-6">
      {/* Edit toolbar */}
      <div className="sticky top-0 z-10 -mx-1 flex items-center gap-3 rounded-lg border border-zinc-200 bg-white/90 px-3 py-2 backdrop-blur">
        <span className="text-xs text-zinc-500">
          Edit any field. Coverage updates live.
        </span>
        <div className="ml-auto flex items-center gap-2">
          {saveMsg && <span className="text-xs text-zinc-500">{saveMsg}</span>}
          {hasOriginal && (
            <button
              type="button"
              onClick={revert}
              disabled={saving}
              className="rounded border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
            >
              Revert to original
            </button>
          )}
          <button
            type="button"
            onClick={save}
            disabled={saving || !dirty}
            className="rounded bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-40"
          >
            {saving ? "Saving…" : dirty ? "Save edits" : "Saved"}
          </button>
        </div>
      </div>

      {/* Meeting */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex items-baseline gap-2">
          <Field
            value={m.client}
            onChange={(v) => update((d) => { d.meeting.client = v; })}
            className="text-lg font-semibold"
          />
        </div>
        <Field
          value={m.call_date}
          onChange={(v) => update((d) => { d.meeting.call_date = v; })}
          className="text-sm text-zinc-500"
        />
        <Field
          value={m.summary}
          onChange={(v) => update((d) => { d.meeting.summary = v; })}
          multiline
          className="mt-1 text-sm text-zinc-700"
        />
      </section>

      {/* Tracker */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold">Tracker</h2>
        {pkg.action_items.length === 0 ? (
          <p className="text-sm text-zinc-500">No action items.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {pkg.action_items.map((a, i) => (
              <div key={a.id} className="rounded border border-zinc-100 p-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-500">{a.id}</span>
                  <Field
                    value={a.task}
                    onChange={(v) => update((d) => { d.action_items[i].task = v; })}
                    className="font-medium"
                  />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                  <span>owner:</span>
                  <Field value={a.owner} onChange={(v) => update((d) => { d.action_items[i].owner = v; })} className="w-28" />
                  <span>due:</span>
                  <Field value={a.due} onChange={(v) => update((d) => { d.action_items[i].due = v; })} className="w-32" />
                  <span className={`rounded px-1.5 py-0.5 ${certaintyColor[a.certainty]}`}>{a.certainty}</span>
                  <span className="text-zinc-400">{a.status}</span>
                </div>
                <Quote value={a.source_quote} onChange={(v) => update((d) => { d.action_items[i].source_quote = v; })} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Decisions */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold">Decisions for Nelson</h2>
        {pkg.decisions_needed.length === 0 ? (
          <p className="text-sm text-zinc-500">No decisions needed.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pkg.decisions_needed.map((dn, i) => (
              <li key={dn.id} className="rounded border border-zinc-100 p-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-500">{dn.id}</span>
                  <Field value={dn.decision} onChange={(v) => update((d) => { d.decisions_needed[i].decision = v; })} className="font-medium" />
                </div>
                <Field value={dn.why_it_matters} onChange={(v) => update((d) => { d.decisions_needed[i].why_it_matters = v; })} multiline className="mt-1 text-zinc-600" />
                <Quote value={dn.source_quote} onChange={(v) => update((d) => { d.decisions_needed[i].source_quote = v; })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Open questions */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold">Open questions</h2>
        {pkg.open_questions.length === 0 ? (
          <p className="text-sm text-zinc-500">No open questions.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {pkg.open_questions.map((q, i) => (
              <li key={q.id} className="rounded border border-zinc-100 p-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-500">{q.id}</span>
                  <Field value={q.question} onChange={(v) => update((d) => { d.open_questions[i].question = v; })} />
                  <span className="shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-xs text-blue-800">ask {q.ask}</span>
                </div>
                <Quote value={q.source_quote} onChange={(v) => update((d) => { d.open_questions[i].source_quote = v; })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Rules + context */}
      {(pkg.standing_rules.length > 0 || pkg.context_notes.length > 0) && (
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h2 className="mb-3 text-lg font-semibold">Rules &amp; context</h2>
          {pkg.standing_rules.map((r, i) => (
            <div key={`r${i}`} className="mb-1 text-sm">
              <Field value={r.rule} onChange={(v) => update((d) => { d.standing_rules[i].rule = v; })} />
              <Quote value={r.source_quote} onChange={(v) => update((d) => { d.standing_rules[i].source_quote = v; })} />
            </div>
          ))}
          {pkg.context_notes.map((n, i) => (
            <div key={`n${i}`} className="mb-1 text-sm">
              <Field value={n.note} onChange={(v) => update((d) => { d.context_notes[i].note = v; })} />
              <Quote value={n.source_quote} onChange={(v) => update((d) => { d.context_notes[i].source_quote = v; })} />
            </div>
          ))}
        </section>
      )}

      {/* Draft email */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Draft follow-up email{" "}
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
              needs approval · never sent
            </span>
          </h2>
          <CopyButton text={emailToText(pkg)} />
        </div>
        <div className="mb-2 space-y-1 text-sm">
          <div className="flex items-center gap-2">
            <span className="w-14 text-zinc-500">To</span>
            <Field value={pkg.follow_up_email.to.join(", ")} onChange={(v) => update((d) => { d.follow_up_email.to = v.split(",").map((s) => s.trim()).filter(Boolean); })} />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-zinc-500">Cc</span>
            <Field value={pkg.follow_up_email.cc.join(", ")} onChange={(v) => update((d) => { d.follow_up_email.cc = v.split(",").map((s) => s.trim()).filter(Boolean); })} />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-zinc-500">Subject</span>
            <Field value={pkg.follow_up_email.subject} onChange={(v) => update((d) => { d.follow_up_email.subject = v; })} />
          </div>
        </div>
        <Field
          value={pkg.follow_up_email.body}
          onChange={(v) => update((d) => { d.follow_up_email.body = v; })}
          multiline
          className="rounded border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-800"
        />
      </section>

      {/* Coverage — reflects current edits */}
      <CoverageView coverage={coverage} />
    </div>
  );
}

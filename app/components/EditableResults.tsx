"use client";

import { useEffect, useRef, useState } from "react";
import type { FollowUpPackage } from "@/lib/schema";
import { computeCoverage, type CoverageReport } from "@/lib/coverage";
import CopyButton from "./CopyButton";
import CoverageView from "./CoverageView";

// Editable view of a processed call. Nelson edits any field; coverage
// recomputes live in the browser (same pure computeCoverage the server uses).
// Edits persist to the DB. The email is always a draft — no send action.

const certaintyColor: Record<string, string> = {
  confirmed: "bg-[#E3EAE4] text-[#1C2B26]",
  tentative: "bg-[#F3E6C8] text-[#6b5a1f]",
  unknown: "bg-[#EAE7DF] text-[#6b665c]",
};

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
  if (multiline) {
    return (
      <textarea
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        rows={Math.max(2, value.split("\n").length)}
        className={`field resize-y ${className}`}
      />
    );
  }
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`field ${className}`}
    />
  );
}

function Quote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="mt-1 flex items-start gap-1 text-xs italic text-muted">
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
  hasOriginal: boolean;
  onSaved?: () => void;
}) {
  const [pkg, setPkg] = useState<FollowUpPackage>(initialPkg);
  const [coverage, setCoverage] = useState<CoverageReport>(initialCoverage);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  useEffect(() => {
    setPkg(initialPkg);
    setCoverage(initialCoverage);
    setDirty(false);
    setSaveMsg(null);
  }, [callId, initialPkg, initialCoverage]);

  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setCoverage(computeCoverage(rawNotes, pkg));
  }, [pkg, rawNotes]);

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
      <div className="sticky top-4 z-10 flex items-center gap-3 rounded-full border border-line bg-card/90 px-4 py-2 backdrop-blur">
        <span className="label">Edit · live coverage</span>
        <div className="ml-auto flex items-center gap-2">
          {saveMsg && <span className="text-xs text-muted">{saveMsg}</span>}
          {hasOriginal && (
            <button type="button" onClick={revert} disabled={saving} className="btn btn-secondary">
              Revert
            </button>
          )}
          <button type="button" onClick={save} disabled={saving || !dirty} className="btn btn-primary">
            {saving ? "Saving" : dirty ? "Save" : "Saved"}
          </button>
        </div>
      </div>

      {/* Meeting */}
      <section className="card">
        <span className="label">Meeting</span>
        <div className="mt-2">
          <Field
            value={m.client}
            onChange={(v) => update((d) => { d.meeting.client = v; })}
            className="display text-2xl"
          />
        </div>
        <Field
          value={m.call_date}
          onChange={(v) => update((d) => { d.meeting.call_date = v; })}
          className="text-sm text-muted"
        />
        <Field
          value={m.summary}
          onChange={(v) => update((d) => { d.meeting.summary = v; })}
          multiline
          className="mt-2 text-sm leading-relaxed text-foreground"
        />
      </section>

      {/* Tracker */}
      <section className="card">
        <span className="label">Tracker</span>
        {pkg.action_items.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No action items.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {pkg.action_items.map((a, i) => (
              <div key={a.id} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="label shrink-0">{a.id}</span>
                  <Field
                    value={a.task}
                    onChange={(v) => update((d) => { d.action_items[i].task = v; })}
                    className="font-medium"
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="label">owner</span>
                  <Field value={a.owner} onChange={(v) => update((d) => { d.action_items[i].owner = v; })} className="w-28" />
                  <span className="label">due</span>
                  <Field value={a.due} onChange={(v) => update((d) => { d.action_items[i].due = v; })} className="w-32" />
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${certaintyColor[a.certainty]}`}>{a.certainty}</span>
                  <span className="label">{a.status.replace(/_/g, " ")}</span>
                </div>
                <Quote value={a.source_quote} onChange={(v) => update((d) => { d.action_items[i].source_quote = v; })} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Decisions */}
      <section className="card">
        <span className="label">Decisions for the founder</span>
        {pkg.decisions_needed.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No decisions needed.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {pkg.decisions_needed.map((dn, i) => (
              <li key={dn.id} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="label shrink-0">{dn.id}</span>
                  <Field value={dn.decision} onChange={(v) => update((d) => { d.decisions_needed[i].decision = v; })} className="font-medium" />
                </div>
                <Field value={dn.why_it_matters} onChange={(v) => update((d) => { d.decisions_needed[i].why_it_matters = v; })} multiline className="mt-1 text-foreground" />
                <Quote value={dn.source_quote} onChange={(v) => update((d) => { d.decisions_needed[i].source_quote = v; })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Open questions */}
      <section className="card">
        <span className="label">Open questions</span>
        {pkg.open_questions.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No open questions.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {pkg.open_questions.map((q, i) => (
              <li key={q.id} className="rounded-xl border border-line p-3">
                <div className="flex items-center gap-2">
                  <span className="label shrink-0">{q.id}</span>
                  <Field value={q.question} onChange={(v) => update((d) => { d.open_questions[i].question = v; })} />
                  <span className="shrink-0 rounded-full bg-[#E3EAE4] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#1C2B26]">ask {q.ask}</span>
                </div>
                <Quote value={q.source_quote} onChange={(v) => update((d) => { d.open_questions[i].source_quote = v; })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Rules + context */}
      {(pkg.standing_rules.length > 0 || pkg.context_notes.length > 0) && (
        <section className="card">
          <span className="label">Rules &amp; context</span>
          <div className="mt-3 flex flex-col gap-1 text-sm">
            {pkg.standing_rules.map((r, i) => (
              <div key={`r${i}`}>
                <Field value={r.rule} onChange={(v) => update((d) => { d.standing_rules[i].rule = v; })} />
                <Quote value={r.source_quote} onChange={(v) => update((d) => { d.standing_rules[i].source_quote = v; })} />
              </div>
            ))}
            {pkg.context_notes.map((n, i) => (
              <div key={`n${i}`}>
                <Field value={n.note} onChange={(v) => update((d) => { d.context_notes[i].note = v; })} />
                <Quote value={n.source_quote} onChange={(v) => update((d) => { d.context_notes[i].source_quote = v; })} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Draft email */}
      <section className="card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="label">Draft follow-up email</span>
            <span className="rounded-full bg-[#F3E6C8] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#6b5a1f]">
              never sent
            </span>
          </div>
          <CopyButton text={emailToText(pkg)} />
        </div>
        <div className="mt-4 space-y-1.5 text-sm">
          <div className="flex items-center gap-2">
            <span className="label w-12">To</span>
            <Field value={pkg.follow_up_email.to.join(", ")} onChange={(v) => update((d) => { d.follow_up_email.to = v.split(",").map((s) => s.trim()).filter(Boolean); })} />
          </div>
          <div className="flex items-center gap-2">
            <span className="label w-12">Cc</span>
            <Field value={pkg.follow_up_email.cc.join(", ")} onChange={(v) => update((d) => { d.follow_up_email.cc = v.split(",").map((s) => s.trim()).filter(Boolean); })} />
          </div>
          <div className="flex items-center gap-2">
            <span className="label w-12">Subject</span>
            <Field value={pkg.follow_up_email.subject} onChange={(v) => update((d) => { d.follow_up_email.subject = v; })} />
          </div>
        </div>
        <textarea
          value={pkg.follow_up_email.body}
          onChange={(e) => update((d) => { d.follow_up_email.body = e.target.value; })}
          rows={Math.max(6, pkg.follow_up_email.body.split("\n").length)}
          className="notes-box mt-3 w-full resize-y focus:outline-none"
        />
      </section>

      {/* Coverage */}
      <CoverageView coverage={coverage} />
    </div>
  );
}

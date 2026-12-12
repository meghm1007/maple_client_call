import type { FollowUpPackage } from "@/lib/schema";
import type { CoverageReport } from "@/lib/coverage";
import CopyButton from "./CopyButton";
import CoverageView from "./CoverageView";

const certaintyColor: Record<string, string> = {
  confirmed: "bg-green-100 text-green-800",
  tentative: "bg-amber-100 text-amber-800",
  unknown: "bg-zinc-200 text-zinc-700",
};

const statusLabel: Record<string, string> = {
  open: "Open",
  waiting_on_client: "Waiting on client",
  blocked: "Blocked",
};

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${className}`}>
      {children}
    </span>
  );
}

function emailToText(pkg: FollowUpPackage): string {
  const e = pkg.follow_up_email;
  const lines = [
    `To: ${e.to.join(", ")}`,
    e.cc.length ? `Cc: ${e.cc.join(", ")}` : null,
    `Subject: ${e.subject}`,
    "",
    e.body,
  ].filter((l) => l !== null);
  return lines.join("\n");
}

export default function Results({
  pkg,
  coverage,
}: {
  pkg: FollowUpPackage;
  coverage: CoverageReport;
}) {
  const m = pkg.meeting;

  return (
    <div className="flex flex-col gap-6">
      {/* Meeting header */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-lg font-semibold">
          {m.client || "Client"}{" "}
          <span className="font-normal text-zinc-500">· {m.call_date || "date unknown"}</span>
        </h2>
        {m.summary && <p className="mt-1 text-sm text-zinc-700">{m.summary}</p>}
        {m.attendees.length > 0 && (
          <p className="mt-2 text-xs text-zinc-500">
            {m.attendees
              .map((a) => `${a.name} (${a.role}, ${a.side})`)
              .join(" · ")}
          </p>
        )}
      </section>

      {/* Tracker table */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold">Tracker</h2>
        {pkg.action_items.length === 0 ? (
          <p className="text-sm text-zinc-500">No action items.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500">
                  <th className="py-2 pr-2">ID</th>
                  <th className="py-2 pr-2">Task</th>
                  <th className="py-2 pr-2">Owner</th>
                  <th className="py-2 pr-2">Due</th>
                  <th className="py-2 pr-2">Certainty</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 pr-2">Depends on</th>
                </tr>
              </thead>
              <tbody>
                {pkg.action_items.map((a) => (
                  <tr key={a.id} className="border-b border-zinc-100 align-top">
                    <td className="py-2 pr-2 font-mono text-xs text-zinc-500">{a.id}</td>
                    <td className="py-2 pr-2">
                      {a.task}
                      <div className="mt-0.5 text-xs italic text-zinc-400">
                        &ldquo;{a.source_quote}&rdquo;
                      </div>
                    </td>
                    <td className="py-2 pr-2">{a.owner}</td>
                    <td className="py-2 pr-2">{a.due}</td>
                    <td className="py-2 pr-2">
                      <Badge className={certaintyColor[a.certainty]}>{a.certainty}</Badge>
                    </td>
                    <td className="py-2 pr-2">{statusLabel[a.status] ?? a.status}</td>
                    <td className="py-2 pr-2 font-mono text-xs text-zinc-500">
                      {a.depends_on.join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Decisions for the founder */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold">Decisions for Nelson</h2>
        {pkg.decisions_needed.length === 0 ? (
          <p className="text-sm text-zinc-500">No decisions needed.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pkg.decisions_needed.map((d) => (
              <li key={d.id} className="rounded border border-zinc-100 p-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs text-zinc-500">{d.id}</span>
                  <span className="font-medium">{d.decision}</span>
                </div>
                <p className="mt-1 text-sm text-zinc-600">{d.why_it_matters}</p>
                {d.options.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-sm text-zinc-700">
                    {d.options.map((o, i) => (
                      <li key={i}>{o}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-1 text-xs italic text-zinc-400">
                  &ldquo;{d.source_quote}&rdquo;
                </div>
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
          <ul className="flex flex-col gap-2">
            {pkg.open_questions.map((q) => (
              <li key={q.id} className="flex items-start gap-2 text-sm">
                <span className="font-mono text-xs text-zinc-500">{q.id}</span>
                <div>
                  <span>{q.question}</span>{" "}
                  <Badge className="bg-blue-100 text-blue-800">ask {q.ask}</Badge>
                  <div className="mt-0.5 text-xs italic text-zinc-400">
                    &ldquo;{q.source_quote}&rdquo;
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Standing rules + context notes (compact) */}
      {(pkg.standing_rules.length > 0 || pkg.context_notes.length > 0) && (
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h2 className="mb-3 text-lg font-semibold">Rules & context</h2>
          {pkg.standing_rules.length > 0 && (
            <>
              <h3 className="text-sm font-semibold text-zinc-600">Standing rules</h3>
              <ul className="mb-3 list-disc pl-5 text-sm text-zinc-700">
                {pkg.standing_rules.map((r, i) => (
                  <li key={i}>{r.rule}</li>
                ))}
              </ul>
            </>
          )}
          {pkg.context_notes.length > 0 && (
            <>
              <h3 className="text-sm font-semibold text-zinc-600">Context notes</h3>
              <ul className="list-disc pl-5 text-sm text-zinc-700">
                {pkg.context_notes.map((n, i) => (
                  <li key={i}>{n.note}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {/* Draft follow-up email */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Draft follow-up email{" "}
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
              needs approval
            </span>
          </h2>
          <CopyButton text={emailToText(pkg)} />
        </div>
        <dl className="mb-3 space-y-0.5 text-sm">
          <div>
            <span className="text-zinc-500">To: </span>
            {pkg.follow_up_email.to.join(", ")}
          </div>
          {pkg.follow_up_email.cc.length > 0 && (
            <div>
              <span className="text-zinc-500">Cc: </span>
              {pkg.follow_up_email.cc.join(", ")}
            </div>
          )}
          <div>
            <span className="text-zinc-500">Subject: </span>
            {pkg.follow_up_email.subject}
          </div>
        </dl>
        <pre className="whitespace-pre-wrap rounded border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-800">
          {pkg.follow_up_email.body}
        </pre>
      </section>

      {/* Coverage */}
      <CoverageView coverage={coverage} />
    </div>
  );
}

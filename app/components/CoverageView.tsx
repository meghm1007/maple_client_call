import type { CoverageReport } from "@/lib/coverage";

const statusClass: Record<string, string> = {
  covered: "text-[#3f3b34]",
  partial: "bg-[#F3E6C8] text-[#6b5a1f] rounded px-0.5",
  missed: "bg-[#F3D4C8] text-[#8a2f12] rounded px-0.5",
};

export default function CoverageView({ coverage }: { coverage: CoverageReport }) {
  const pct = Math.round(coverage.coveredRatio * 100);
  const missedCount = coverage.missedSegments.length;
  const hasProblems =
    missedCount > 0 ||
    coverage.fabricatedQuotes.length > 0 ||
    coverage.ambiguousQuotes.length > 0;

  return (
    <section className="card">
      <div className="mb-4 flex items-baseline justify-between">
        <span className="label">Coverage</span>
        <span
          className={`text-xs font-medium ${hasProblems ? "text-[#B4481F]" : "text-[#1C2B26]"}`}
        >
          {pct}% covered · {missedCount} missed
        </span>
      </div>

      <p className="mb-4 text-xs leading-relaxed text-muted">
        Computed in plain code: every item&rsquo;s source quote is located in your
        notes and the covered text shown plain. Highlighted text was never quoted
        by any item &mdash; a potential dropped detail.
      </p>

      <div className="notes-box leading-7">
        {coverage.segments.map((seg, i) => (
          <span
            key={i}
            className={statusClass[seg.status]}
            title={
              seg.itemIds.length
                ? `covered by ${seg.itemIds.join(", ")}`
                : seg.status === "missed"
                  ? "not covered by any item"
                  : undefined
            }
          >
            {seg.text}
          </span>
        ))}
      </div>

      {missedCount > 0 && (
        <div className="mt-5">
          <span className="label text-[#B4481F]">Missed segments</span>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
            {coverage.missedSegments.map((s, i) => (
              <li key={i} className="italic">
                &ldquo;{s.text.trim()}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}

      {coverage.fabricatedQuotes.length > 0 && (
        <div className="mt-5">
          <span className="label text-[#B4481F]">Quotes not found in notes</span>
          <p className="mb-1 mt-1 text-xs text-muted">
            These items cite text that isn&rsquo;t in the notes verbatim. Verify
            them manually.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {coverage.fabricatedQuotes.map((f, i) => (
              <li key={i}>
                <span className="font-mono text-xs text-muted">{f.itemId}</span>{" "}
                &mdash; &ldquo;{f.quote}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}

      {coverage.ambiguousQuotes.length > 0 && (
        <div className="mt-5">
          <span className="label text-[#6b5a1f]">Ambiguous quotes</span>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
            {coverage.ambiguousQuotes.map((f, i) => (
              <li key={i}>
                <span className="font-mono text-xs text-muted">{f.itemId}</span>{" "}
                &mdash; &ldquo;{f.quote}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

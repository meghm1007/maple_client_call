import type { CoverageReport } from "@/lib/coverage";

const statusColor: Record<string, string> = {
  covered: "bg-green-100 text-green-900",
  partial: "bg-amber-100 text-amber-900",
  missed: "bg-red-200 text-red-900",
};

export default function CoverageView({ coverage }: { coverage: CoverageReport }) {
  const pct = Math.round(coverage.coveredRatio * 100);
  const missedCount = coverage.missedSegments.length;
  const hasProblems =
    missedCount > 0 ||
    coverage.fabricatedQuotes.length > 0 ||
    coverage.ambiguousQuotes.length > 0;

  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-5">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Coverage</h2>
        <span
          className={`text-sm font-medium ${
            hasProblems ? "text-red-700" : "text-green-700"
          }`}
        >
          {pct}% of notes covered · {missedCount} segment
          {missedCount === 1 ? "" : "s"} missed
        </span>
      </div>

      <p className="mb-4 text-xs text-zinc-500">
        Computed in plain code: every item&rsquo;s source quote is located in your
        notes and the covered text marked green. Red text was never quoted by any
        item &mdash; a potential dropped detail.
      </p>

      {/* Rendered notes with coverage highlighting */}
      <div className="rounded border border-zinc-200 bg-zinc-50 p-3 text-sm leading-7">
        {coverage.segments.map((seg, i) => (
          <span
            key={i}
            className={seg.status === "covered" ? "text-zinc-700" : statusColor[seg.status]}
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
        <div className="mt-4">
          <h3 className="mb-1 text-sm font-semibold text-red-700">
            Missed segments
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700">
            {coverage.missedSegments.map((s, i) => (
              <li key={i} className="italic">
                &ldquo;{s.text.trim()}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}

      {coverage.fabricatedQuotes.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-sm font-semibold text-red-700">
            Quotes not found in notes
          </h3>
          <p className="mb-1 text-xs text-zinc-500">
            These items cite text that isn&rsquo;t in the notes verbatim &mdash;
            the model may have paraphrased. Verify them manually.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700">
            {coverage.fabricatedQuotes.map((f, i) => (
              <li key={i}>
                <span className="font-mono text-xs text-zinc-500">{f.itemId}</span>{" "}
                &mdash; &ldquo;{f.quote}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}

      {coverage.ambiguousQuotes.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-sm font-semibold text-amber-700">
            Ambiguous quotes (matched more than once)
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700">
            {coverage.ambiguousQuotes.map((f, i) => (
              <li key={i}>
                <span className="font-mono text-xs text-zinc-500">{f.itemId}</span>{" "}
                &mdash; &ldquo;{f.quote}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

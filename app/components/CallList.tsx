"use client";

export interface CallSummary {
  id: string;
  source: "manual" | "fathom";
  title: string | null;
  call_date: string | null;
  status: "pending" | "processed" | "error";
  created_at: string;
}

const statusDot: Record<string, string> = {
  processed: "bg-[#1C2B26]",
  pending: "bg-[#C9A227]",
  error: "bg-[#B4481F]",
};

export default function CallList({
  calls,
  selectedId,
  onSelect,
  onNew,
}: {
  calls: CallSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <aside className="flex w-64 shrink-0 flex-col gap-4">
      <button type="button" onClick={onNew} className="btn btn-secondary w-full">
        + New call
      </button>

      <div className="flex flex-col gap-2">
        <span className="label px-1">Saved calls</span>
        {calls.length === 0 ? (
          <p className="px-1 py-1 text-sm text-muted">No saved calls yet.</p>
        ) : (
          calls.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className={`rounded-xl border px-3.5 py-3 text-left transition-colors ${
                selectedId === c.id
                  ? "border-line bg-card"
                  : "border-transparent hover:bg-card/70"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${statusDot[c.status]}`}
                  title={c.status}
                />
                <span className="truncate text-sm font-medium text-foreground">
                  {c.title || "Untitled call"}
                </span>
              </div>
              <div className="mt-1 pl-3.5">
                <span className="label">{c.source}</span>
              </div>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}

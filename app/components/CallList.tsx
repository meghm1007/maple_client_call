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
  processed: "bg-green-500",
  pending: "bg-amber-500",
  error: "bg-red-500",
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
    <aside className="flex w-60 shrink-0 flex-col gap-2">
      <button
        type="button"
        onClick={onNew}
        className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
      >
        + New (paste notes)
      </button>
      <div className="flex flex-col gap-1">
        {calls.length === 0 ? (
          <p className="px-1 py-2 text-xs text-zinc-400">No saved calls yet.</p>
        ) : (
          calls.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                selectedId === c.id
                  ? "border-zinc-400 bg-white"
                  : "border-transparent hover:bg-white"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${statusDot[c.status]}`}
                  title={c.status}
                />
                <span className="truncate font-medium">
                  {c.title || "Untitled call"}
                </span>
              </div>
              <div className="mt-0.5 pl-4 text-xs text-zinc-400">
                {c.call_date || c.created_at.slice(0, 10)} · {c.source}
              </div>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}

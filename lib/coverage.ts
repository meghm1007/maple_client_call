// Coverage check — plain, deterministic string containment. No LLM.
//
// The founder's fear is that something from a call gets dropped. The model is
// instructed to copy a `source_quote` character-for-character from the notes
// into every item (see prompts/system.md, rule 2). This module verifies that
// claim mechanically: it locates each quote inside the raw notes, marks those
// character spans "covered", and reports whatever is left over as a gap.
//
// Why this is trustworthy: it is pure string math on the original notes. A
// dropped sentence physically cannot be covered, so it shows up. A quote the
// model paraphrased or invented fails to locate, so it is flagged as fabricated
// rather than silently counted as coverage. Same input always gives the same
// result.
//
// Matching is NORMALIZED (whitespace collapsed, lowercased, smart-quotes
// folded) so an honestly-copied quote that differs only cosmetically still
// matches — but we never "fix" typos: the quote's own characters are compared
// as-is apart from those cosmetic normalizations, and the original notes text
// is what we display.

import type { FollowUpPackage } from "./schema";

export type SegmentStatus = "covered" | "partial" | "missed";

export interface Segment {
  text: string; // original slice of the notes, shown to the user
  status: SegmentStatus;
  coveredRatio: number; // fraction of non-whitespace chars covered (0..1)
  itemIds: string[]; // which item quotes touched this segment
}

export interface FabricatedQuote {
  itemId: string; // e.g. "A1", "D2", "meeting", "rule#0"
  quote: string;
}

export interface CoverageReport {
  coveredRatio: number; // fraction of non-whitespace chars covered overall
  coveredChars: number;
  totalChars: number; // non-whitespace char count of the notes
  segments: Segment[];
  missedSegments: Segment[];
  fabricatedQuotes: FabricatedQuote[];
  ambiguousQuotes: FabricatedQuote[]; // quote matched in more than one place
}

// A quote pulled from the package, tagged with which item it belongs to.
interface TaggedQuote {
  itemId: string;
  quote: string;
}

// Covered ≥ this fraction of a segment's non-whitespace chars → "covered".
const COVERED_THRESHOLD = 0.9;

// --- Normalization -----------------------------------------------------------

// Fold characters that honestly-copied quotes may differ on without changing
// meaning. We do NOT touch letters/typos — only case, whitespace runs, and the
// handful of unicode punctuation variants that get swapped on paste.
function normalizeChar(ch: string): string {
  switch (ch) {
    case "‘": // ‘
    case "’": // ’
      return "'";
    case "“": // “
    case "”": // ”
      return '"';
    case "–": // –
    case "—": // —
      return "-";
    case "…": // …
      return ".";
    case " ": // non-breaking space
      return " ";
    default:
      return ch.toLowerCase();
  }
}

function isWhitespace(ch: string): boolean {
  return /\s/.test(ch);
}

// Build a normalized string from the notes plus an index map back to the
// original offsets. Runs of whitespace collapse to a single space; each
// normalized char records which original index it came from so we can map a
// normalized match span back onto the real notes.
interface Normalized {
  text: string; // normalized notes
  map: number[]; // map[i] = original index of normalized char i
}

function normalizeNotes(notes: string): Normalized {
  let out = "";
  const map: number[] = [];
  let prevWasSpace = false;
  for (let i = 0; i < notes.length; i++) {
    const ch = notes[i];
    if (isWhitespace(ch)) {
      if (prevWasSpace) continue; // collapse run
      out += " ";
      map.push(i);
      prevWasSpace = true;
    } else {
      out += normalizeChar(ch);
      map.push(i);
      prevWasSpace = false;
    }
  }
  return { text: out, map };
}

// Normalize a quote the same way (no index map needed). Leading/trailing
// whitespace is trimmed so a quote with a stray edge space still matches.
function normalizeQuote(quote: string): string {
  let out = "";
  let prevWasSpace = false;
  for (let i = 0; i < quote.length; i++) {
    const ch = quote[i];
    if (isWhitespace(ch)) {
      if (prevWasSpace) continue;
      out += " ";
      prevWasSpace = true;
    } else {
      out += normalizeChar(ch);
      prevWasSpace = false;
    }
  }
  return out.trim();
}

// --- Quote collection --------------------------------------------------------

// Every source_quote in the package, in the 5 buckets rule 1 names plus the
// meeting intro. The follow-up email and meeting.summary are DERIVED (they
// restate, they don't consume notes), so they are intentionally excluded.
function collectQuotes(pkg: FollowUpPackage): TaggedQuote[] {
  const quotes: TaggedQuote[] = [];
  if (pkg.meeting?.source_quote) {
    quotes.push({ itemId: "meeting", quote: pkg.meeting.source_quote });
  }
  for (const a of pkg.action_items ?? []) {
    quotes.push({ itemId: a.id || "action", quote: a.source_quote });
  }
  for (const d of pkg.decisions_needed ?? []) {
    quotes.push({ itemId: d.id || "decision", quote: d.source_quote });
  }
  for (const q of pkg.open_questions ?? []) {
    quotes.push({ itemId: q.id || "question", quote: q.source_quote });
  }
  pkg.standing_rules?.forEach((r, i) => {
    quotes.push({ itemId: `rule#${i + 1}`, quote: r.source_quote });
  });
  pkg.context_notes?.forEach((n, i) => {
    quotes.push({ itemId: `note#${i + 1}`, quote: n.source_quote });
  });
  return quotes.filter((q) => q.quote && q.quote.trim().length > 0);
}

// --- Segmentation ------------------------------------------------------------

// Split the notes into small parts on sentence/clause punctuation (. , ? ! ;)
// so coverage is checked at a fine grain — these notes are one big paragraph,
// not line-per-point. Each segment keeps its original character span.
interface SpanSegment {
  start: number; // inclusive, original index
  end: number; // exclusive, original index
}

function segmentNotes(notes: string): SpanSegment[] {
  const segments: SpanSegment[] = [];
  const breakers = new Set([".", ",", "?", "!", ";"]);
  let start = 0;
  for (let i = 0; i < notes.length; i++) {
    if (breakers.has(notes[i])) {
      // include the punctuation mark in the segment
      segments.push({ start, end: i + 1 });
      start = i + 1;
    }
  }
  if (start < notes.length) {
    segments.push({ start, end: notes.length });
  }
  return segments;
}

// --- Main --------------------------------------------------------------------

export function computeCoverage(
  notes: string,
  pkg: FollowUpPackage,
): CoverageReport {
  const norm = normalizeNotes(notes);
  const covered = new Array<boolean>(notes.length).fill(false);
  const itemsAt = new Array<Set<string>>(notes.length);

  const fabricatedQuotes: FabricatedQuote[] = [];
  const ambiguousQuotes: FabricatedQuote[] = [];

  for (const { itemId, quote } of collectQuotes(pkg)) {
    const nq = normalizeQuote(quote);
    if (nq.length === 0) continue;

    // Find every occurrence in the normalized notes.
    const starts: number[] = [];
    let from = 0;
    while (true) {
      const idx = norm.text.indexOf(nq, from);
      if (idx === -1) break;
      starts.push(idx);
      from = idx + 1; // allow overlaps; cheap and avoids missing adjacency
    }

    if (starts.length === 0) {
      // Quote isn't in the notes — model paraphrased or invented it.
      fabricatedQuotes.push({ itemId, quote });
      continue;
    }
    if (starts.length > 1) {
      ambiguousQuotes.push({ itemId, quote });
    }

    // Mark every occurrence covered (marking all is safest — we don't want a
    // real covered region to read as a gap just because the quote repeats).
    for (const ni of starts) {
      for (let k = ni; k < ni + nq.length; k++) {
        const orig = norm.map[k];
        if (orig === undefined) continue;
        covered[orig] = true;
        (itemsAt[orig] ??= new Set<string>()).add(itemId);
      }
    }
  }

  // Overall coverage counts non-whitespace characters only — whitespace isn't
  // information that can be dropped.
  let totalChars = 0;
  let coveredChars = 0;
  for (let i = 0; i < notes.length; i++) {
    if (isWhitespace(notes[i])) continue;
    totalChars++;
    if (covered[i]) coveredChars++;
  }

  // Build per-segment report.
  const segments: Segment[] = [];
  for (const seg of segmentNotes(notes)) {
    let segTotal = 0;
    let segCovered = 0;
    const ids = new Set<string>();
    for (let i = seg.start; i < seg.end; i++) {
      if (isWhitespace(notes[i])) continue;
      segTotal++;
      if (covered[i]) {
        segCovered++;
        itemsAt[i]?.forEach((id) => ids.add(id));
      }
    }
    const text = notes.slice(seg.start, seg.end);
    // Segments that are pure whitespace/punctuation carry no information —
    // treat them as covered so they don't pollute the missed list.
    if (segTotal === 0) {
      segments.push({ text, status: "covered", coveredRatio: 1, itemIds: [] });
      continue;
    }
    const ratio = segCovered / segTotal;
    let status: SegmentStatus;
    if (ratio >= COVERED_THRESHOLD) status = "covered";
    else if (ratio > 0) status = "partial";
    else status = "missed";
    segments.push({
      text,
      status,
      coveredRatio: ratio,
      itemIds: Array.from(ids).sort(),
    });
  }

  const missedSegments = segments.filter((s) => s.status === "missed");

  return {
    coveredRatio: totalChars === 0 ? 1 : coveredChars / totalChars,
    coveredChars,
    totalChars,
    segments,
    missedSegments,
    fabricatedQuotes,
    ambiguousQuotes,
  };
}

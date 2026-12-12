import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { FOLLOW_UP_SCHEMA, type FollowUpPackage } from "@/lib/schema";
import { computeCoverage } from "@/lib/coverage";

// Read the system prompt from disk on each request. It's small and this keeps
// edits to prompts/system.md live without a restart. The key is server-side
// only (ANTHROPIC_API_KEY in .env.local) — the SDK reads it from the env.
async function loadSystemPrompt(): Promise<string> {
  const p = path.join(process.cwd(), "prompts", "system.md");
  return readFile(p, "utf8");
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not set. Add it to .env.local." },
      { status: 500 },
    );
  }

  let notes: string;
  let today: string;
  try {
    const body = await req.json();
    notes = typeof body.notes === "string" ? body.notes : "";
    today =
      typeof body.today === "string" && body.today
        ? body.today
        : new Date().toISOString().slice(0, 10);
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!notes.trim()) {
    return NextResponse.json({ error: "No notes provided." }, { status: 400 });
  }

  const system = await loadSystemPrompt();
  const client = new Anthropic();

  let pkg: FollowUpPackage;
  try {
    const response = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 16000,
      system,
      output_config: {
        format: { type: "json_schema", schema: FOLLOW_UP_SCHEMA },
      },
      messages: [
        {
          role: "user",
          content: `Today's date is ${today}.\n\nRaw call notes:\n${notes}`,
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return NextResponse.json(
        { error: "The model declined to process these notes." },
        { status: 422 },
      );
    }

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      return NextResponse.json(
        { error: "Model returned no text output." },
        { status: 502 },
      );
    }
    pkg = JSON.parse(textBlock.text) as FollowUpPackage;
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      return NextResponse.json(
        { error: `Claude API error (${err.status}): ${err.message}` },
        { status: 502 },
      );
    }
    const message = err instanceof Error ? err.message : "Unknown error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  // Coverage is computed server-side on the exact notes we sent and the exact
  // package the model returned — deterministic, no second model call.
  const coverage = computeCoverage(notes, pkg);

  return NextResponse.json({ pkg, coverage });
}

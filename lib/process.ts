import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { FOLLOW_UP_SCHEMA, type FollowUpPackage } from "./schema";
import { computeCoverage, type CoverageReport } from "./coverage";

// Shared processing: raw notes + today's date -> model package + deterministic
// coverage. Used by both the manual paste route and the Fathom webhook. Throws
// typed errors; each caller maps them (route -> HTTP, webhook -> error row).

export class ProcessError extends Error {
  constructor(
    message: string,
    public readonly kind: "no_key" | "refusal" | "no_output" | "api" | "unknown",
  ) {
    super(message);
    this.name = "ProcessError";
  }
}

export interface ProcessResult {
  pkg: FollowUpPackage;
  coverage: CoverageReport;
}

async function loadSystemPrompt(): Promise<string> {
  return readFile(path.join(process.cwd(), "prompts", "system.md"), "utf8");
}

export async function processNotes(
  rawNotes: string,
  today: string,
): Promise<ProcessResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ProcessError(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local.",
      "no_key",
    );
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
          content: `Today's date is ${today}.\n\nRaw call notes:\n${rawNotes}`,
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      throw new ProcessError(
        "The model declined to process these notes.",
        "refusal",
      );
    }

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new ProcessError("Model returned no text output.", "no_output");
    }
    pkg = JSON.parse(textBlock.text) as FollowUpPackage;
  } catch (err) {
    if (err instanceof ProcessError) throw err;
    if (err instanceof Anthropic.APIError) {
      throw new ProcessError(
        `Claude API error (${err.status}): ${err.message}`,
        "api",
      );
    }
    throw new ProcessError(
      err instanceof Error ? err.message : "Unknown error.",
      "unknown",
    );
  }

  const coverage = computeCoverage(rawNotes, pkg);
  return { pkg, coverage };
}

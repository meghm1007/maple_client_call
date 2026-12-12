import { NextResponse } from "next/server";
import { listCalls } from "@/lib/calls";

export async function GET() {
  try {
    const calls = await listCalls();
    return NextResponse.json({ calls });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

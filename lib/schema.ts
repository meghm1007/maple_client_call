// JSON schema + TypeScript types for the follow-up package the model returns.
// The schema here is what we pass to the Claude API as output_config.format so
// the response is guaranteed to parse. It must stay in sync with the SCHEMA
// block in prompts/system.md — that file is the model's instructions, this is
// the machine-enforced shape.

// ---- TypeScript types (what the rest of the app consumes) ----

export type Side = "client" | "us";
export type Certainty = "confirmed" | "tentative" | "unknown";
export type ActionStatus = "open" | "waiting_on_client" | "blocked";
export type AskWho = "nelson" | "client";

export interface Attendee {
  name: string;
  role: string;
  side: Side;
}

export interface Meeting {
  client: string;
  attendees: Attendee[];
  call_date: string;
  summary: string;
  source_quote: string;
}

export interface ActionItem {
  id: string;
  task: string;
  owner: string;
  due: string;
  certainty: Certainty;
  status: ActionStatus;
  depends_on: string[];
  source_quote: string;
}

export interface DecisionNeeded {
  id: string;
  decision: string;
  why_it_matters: string;
  options: string[];
  source_quote: string;
}

export interface OpenQuestion {
  id: string;
  question: string;
  ask: AskWho;
  source_quote: string;
}

export interface StandingRule {
  rule: string;
  source_quote: string;
}

export interface ContextNote {
  note: string;
  source_quote: string;
}

export interface FollowUpEmail {
  status: "draft_needs_approval";
  to: string[];
  cc: string[];
  subject: string;
  body: string;
}

export interface FollowUpPackage {
  meeting: Meeting;
  action_items: ActionItem[];
  decisions_needed: DecisionNeeded[];
  open_questions: OpenQuestion[];
  standing_rules: StandingRule[];
  context_notes: ContextNote[];
  follow_up_email: FollowUpEmail;
}

// ---- JSON Schema (passed to the API) ----
// Structured outputs require additionalProperties: false on every object and
// every property listed in `required`. String constraints (minLength etc.) are
// unsupported, so we don't use them.

export const FOLLOW_UP_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    meeting: {
      type: "object",
      additionalProperties: false,
      properties: {
        client: { type: "string" },
        attendees: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              name: { type: "string" },
              role: { type: "string" },
              side: { type: "string", enum: ["client", "us"] },
            },
            required: ["name", "role", "side"],
          },
        },
        call_date: { type: "string" },
        summary: { type: "string" },
        source_quote: { type: "string" },
      },
      required: ["client", "attendees", "call_date", "summary", "source_quote"],
    },
    action_items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          task: { type: "string" },
          owner: { type: "string" },
          due: { type: "string" },
          certainty: {
            type: "string",
            enum: ["confirmed", "tentative", "unknown"],
          },
          status: {
            type: "string",
            enum: ["open", "waiting_on_client", "blocked"],
          },
          depends_on: { type: "array", items: { type: "string" } },
          source_quote: { type: "string" },
        },
        required: [
          "id",
          "task",
          "owner",
          "due",
          "certainty",
          "status",
          "depends_on",
          "source_quote",
        ],
      },
    },
    decisions_needed: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          decision: { type: "string" },
          why_it_matters: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          source_quote: { type: "string" },
        },
        required: ["id", "decision", "why_it_matters", "options", "source_quote"],
      },
    },
    open_questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          question: { type: "string" },
          ask: { type: "string", enum: ["nelson", "client"] },
          source_quote: { type: "string" },
        },
        required: ["id", "question", "ask", "source_quote"],
      },
    },
    standing_rules: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          rule: { type: "string" },
          source_quote: { type: "string" },
        },
        required: ["rule", "source_quote"],
      },
    },
    context_notes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          note: { type: "string" },
          source_quote: { type: "string" },
        },
        required: ["note", "source_quote"],
      },
    },
    follow_up_email: {
      type: "object",
      additionalProperties: false,
      properties: {
        status: { type: "string", enum: ["draft_needs_approval"] },
        to: { type: "array", items: { type: "string" } },
        cc: { type: "array", items: { type: "string" } },
        subject: { type: "string" },
        body: { type: "string" },
      },
      required: ["status", "to", "cc", "subject", "body"],
    },
  },
  required: [
    "meeting",
    "action_items",
    "decisions_needed",
    "open_questions",
    "standing_rules",
    "context_notes",
    "follow_up_email",
  ],
} as const;

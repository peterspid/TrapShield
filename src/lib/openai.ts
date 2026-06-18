import { deterministicNarrative } from "@/lib/scoring";
import { fetchWithTimeout } from "@/lib/fetch-timeout";
import { z } from "zod";
import type { TrapAnalysis } from "@/lib/types";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "watchItems", "executionNote"],
  properties: {
    summary: {
      type: "string",
      description: "A concise trader-facing explanation of the current TrapShield signal."
    },
    watchItems: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: { type: "string" }
    },
    executionNote: {
      type: "string",
      description: "A short risk-management note. Must not be framed as financial advice."
    }
  }
} as const;

const AiNarrativeSchema = z.object({
  summary: z.string().min(1),
  watchItems: z.array(z.string().min(1)).min(2).max(4),
  executionNote: z.string().min(1)
}).strict();

export async function generateAiNarrative(analysis: TrapAnalysis) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      narrative: deterministicNarrative(analysis.signal, analysis.asset, analysis.fakeBreakoutProbability, analysis.features),
      status: "deterministic-fallback" as const
    };
  }

  try {
    const response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        input: [
          {
            role: "system",
            content:
              "You are TrapShield AI, a crypto risk analyst. Explain fake breakout risk without telling the user to buy or sell. Return only valid structured JSON."
          },
          {
            role: "user",
            content: JSON.stringify({
              symbol: analysis.asset.symbol,
              signal: analysis.signal,
              fakeBreakoutProbability: analysis.fakeBreakoutProbability,
              realBreakoutProbability: analysis.realBreakoutProbability,
              riskScore: analysis.riskScore,
              breakoutStrength: analysis.breakoutStrength,
              features: analysis.features,
              zones: {
                entry: analysis.entryZone,
                stop: analysis.stopLoss,
                target: analysis.target
              }
            })
          }
        ],
        text: {
          format: {
            type: "json_schema",
            name: "trapshield_reasoning",
            strict: true,
            schema: RESPONSE_SCHEMA
          }
        }
      })
    }, 15_000);

    if (!response.ok) {
      throw new Error(`OpenAI request failed with ${response.status}`);
    }

    const payload = (await response.json()) as {
      output_text?: string;
      output?: Array<{
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };

    const outputText = payload.output_text ?? extractOutputText(payload.output);
    if (!outputText) throw new Error("OpenAI response did not include output text.");

    const parsed = AiNarrativeSchema.parse(JSON.parse(outputText));

    return {
      narrative: `${parsed.summary} Watch: ${parsed.watchItems.join("; ")}. ${parsed.executionNote}`,
      status: "openai" as const
    };
  } catch (error) {
    console.warn("[TrapShield] OpenAI narrative fallback", {
      message: error instanceof Error ? error.message : "Unknown OpenAI narrative error"
    });
    return {
      narrative: deterministicNarrative(analysis.signal, analysis.asset, analysis.fakeBreakoutProbability, analysis.features),
      status: "deterministic-fallback" as const
    };
  }
}

function extractOutputText(output: Array<{ content?: Array<{ type?: string; text?: string }> }> | undefined) {
  return output
    ?.flatMap((item) => item.content ?? [])
    .map((content) => content.text)
    .filter(Boolean)
    .join("");
}

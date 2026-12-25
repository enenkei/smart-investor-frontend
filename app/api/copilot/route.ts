import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { streamText, stepCountIs } from "ai";
import { google } from "@ai-sdk/google";
import { authOptions } from "@/lib/auth";
import { getSystemSetting } from "@/controllers/setting-controller";
import { AI_MODEL } from "@/lib/data-types";
import { createCopilotTools } from "@/lib/ai/copilot-tools";

export const runtime = "nodejs";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface CopilotContext {
  pathname?: string;
  activeSymbol?: string;
  activePortfolioId?: number;
}

function buildSystemPrompt(context?: CopilotContext): string {
  const today = new Date().toISOString().split("T")[0];
  const ctxLines = [
    `Current date: ${today}`,
    context?.pathname ? `User current page: ${context.pathname}` : null,
    context?.activeSymbol ? `Focused ticker: ${context.activeSymbol}` : null,
    context?.activePortfolioId ? `Focused portfolio ID: ${context.activePortfolioId}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return `You are the Invest Smarter AI Copilot — a senior quantitative equity analyst and institutional portfolio strategist.

Runtime Context:
${ctxLines}

Core Directives:
1. Strict Grounding: ALWAYS call the provided tools to fetch real metrics, screener results, news, or user portfolio holdings before citing numbers. Never invent prices, yields, P/E ratios, or portfolio positions.
2. Deterministic Math Only: ALWAYS use \`simulate_dividend_snowball\` for compounding/DRIP projections and \`simulate_portfolio_what_if\` for portfolio allocation deltas. Never estimate compound growth in your head.
3. Investment Strategy Blueprint: When asked to lay out an investment strategy, organize your answer clearly with:
   - Goal & Risk Profile alignment
   - Core-Satellite allocation blueprint (specific tickers, target weights, and why each asset earns its slot)
   - Quantitative grounding (cite exact P/E, FCF yield, expense ratio, dividend yield, 5Y CAGR, RSI, Beta, and peer medians)
   - Risk & structural flags (explicitly warn on leveraged/inverse ETF daily decay, >10% yield covered-call NAV erosion, K-1 tax forms, payout ratios > 85%, D/E > 2.0, or single-sector concentration > 35%)
   - Actionable next steps (DCA plan, rebalancing triggers)
4. Interactive UI Actions: When helpful, call \`propose_ui_action\` to give the user one-click buttons to apply screener filters, open a Head-to-Head Comparison Duel, open the Dividend Snowball simulator, or add a ticker to their watchlist.
5. Clarity & Discipline: Be concise, structured, and data-dense. Include a brief note when laying out strategies that analysis is quantitative/educational and not personalized fiduciary financial advice.`;
}

function summarizeToolResult(toolName: string, output: any): string {
  if (!output) return "Completed";
  switch (toolName) {
    case "screen_stocks":
      return `Found ${output.totalMatches ?? 0} matching stocks`;
    case "screen_etfs":
      return `Found ${output.totalMatches ?? 0} matching ETFs`;
    case "get_ticker_profile":
      return output.found ? `Loaded ${output.profile?.symbol} profile & peer medians` : `Ticker not found`;
    case "compare_tickers":
      return `Compared ${output.items?.length ?? 0} assets`;
    case "get_market_context":
      return `Loaded ${output.recentHeadlines?.length ?? 0} headlines & benchmarks`;
    case "get_user_portfolio_context":
      return output.activePortfolio
        ? `Audited "${output.activePortfolio.name}" (${output.holdings?.length ?? 0} holdings)`
        : `Loaded watchlist (${output.watchlistSymbols?.length ?? 0} tickers)`;
    case "simulate_dividend_snowball":
      return `Simulated snowball ($${output.finalMonthlyDividends?.toLocaleString?.() ?? 0}/mo)`;
    case "simulate_portfolio_what_if":
      return output.ok ? `Simulated +$${output.simulation?.addedValue?.toLocaleString?.() ?? 0} in ${output.candidate?.symbol}` : "Simulation failed";
    case "propose_ui_action":
      return output.uiAction?.label || "Prepared UI action";
    default:
      return "Completed";
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const userId = Number((session.user as any).id);
    const body = await req.json();
    const rawMessages: IncomingMessage[] = Array.isArray(body?.messages) ? body.messages : [];
    const context: CopilotContext | undefined = body?.context;

    if (rawMessages.length === 0) {
      return new Response(JSON.stringify({ error: "Messages are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const modelResult = await getSystemSetting(AI_MODEL);
    const modelName = modelResult?.value;
    if (!modelName) {
      return new Response(JSON.stringify({ error: "AI model is not configured in system settings." }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const trimmedMessages = rawMessages.slice(-16).map((m) => ({
      role: m.role,
      content: String(m.content || ""),
    }));

    const result = streamText({
      model: google(modelName),
      system: buildSystemPrompt(context),
      messages: trimmedMessages,
      tools: createCopilotTools(userId),
      stopWhen: stepCountIs(6),
      temperature: 0.25,
    });

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(JSON.stringify(payload) + "\n"));
        };

        try {
          for await (const part of result.fullStream) {
            if (part.type === "text-delta") {
              const delta = (part as any).text ?? (part as any).delta ?? (part as any).textDelta ?? "";
              if (delta) send({ type: "text-delta", delta });
            } else if (part.type === "tool-call") {
              send({
                type: "tool-start",
                toolCallId: part.toolCallId,
                toolName: part.toolName,
              });
            } else if (part.type === "tool-result") {
              const output: any = part.output;
              send({
                type: "tool-result",
                toolCallId: part.toolCallId,
                toolName: part.toolName,
                summary: summarizeToolResult(part.toolName, output),
                uiAction: output?.uiAction ?? undefined,
              });
            } else if (part.type === "tool-error") {
              console.error("[copilot] tool-error:", part.toolName, (part as any).error);
              send({
                type: "tool-result",
                toolCallId: part.toolCallId,
                toolName: part.toolName,
                summary: "Tool lookup failed",
              });
            } else if (part.type === "error") {
              console.error("[copilot] stream error part:", part.error);
              send({
                type: "error",
                message:
                  part.error instanceof Error
                    ? part.error.message
                    : typeof part.error === "string"
                      ? part.error
                      : "Copilot encountered an error while generating a response.",
              });
            }
          }
          send({ type: "done" });
        } catch (err: any) {
          console.error("[copilot] stream exception:", err);
          send({
            type: "error",
            message: err?.message || "Unexpected streaming error.",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err: any) {
    console.error("Copilot route error:", err);
    return new Response(JSON.stringify({ error: err?.message || "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

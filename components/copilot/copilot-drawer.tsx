"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Sparkles,
  Send,
  Square,
  Trash2,
  Loader2,
  CheckCircle2,
  SlidersHorizontal,
  Scale,
  Coins,
  Plus,
  Bot,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useCopilotStore, type CopilotMessage } from "@/lib/store/use-copilot-store";
import { useScreenerDialogStore } from "@/lib/store/use-screener-dialog-store";
import { addToWatchlist } from "@/controllers/stock-data-controller";
import type { CopilotUiAction } from "@/lib/ai/copilot-tools";
import { toast } from "sonner";

const STARTER_PROMPTS = [
  {
    label: "Audit My Portfolio",
    prompt:
      "Audit my current portfolio's weighted yield, beta, and sector concentration, and suggest 2 concrete rebalancing improvements.",
  },
  {
    label: "Dividend Growth Strategy",
    prompt:
      "Design a $50,000 dividend growth investment strategy with $500/month contributions targeting $1,500/mo passive income in 15 years. Ground it in real ETFs/stocks from our database.",
  },
  {
    label: "Oversold Quality Stocks",
    prompt:
      "Find 3 oversold (RSI < 35) high-quality stocks, compare them against sector peers, and check their recent news sentiment.",
  },
  {
    label: "Core-Satellite Blueprint",
    prompt:
      "Compare VOO, SCHD, and QQQM side-by-side and recommend a balanced core-satellite allocation for long-term compounding.",
  },
];

const TOOL_LABELS: Record<string, string> = {
  screen_stocks: "Stock Screener",
  screen_etfs: "ETF Screener",
  get_ticker_profile: "Ticker Profile & Peers",
  compare_tickers: "Multi-Ticker Comparison",
  get_market_context: "News & Benchmarks",
  get_user_portfolio_context: "Portfolio Audit",
  simulate_dividend_snowball: "Snowball Engine",
  simulate_portfolio_what_if: "What-If Simulator",
  propose_ui_action: "UI Action",
};

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong key={i} className="font-bold text-foreground">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 bg-muted/60 border border-border/40 rounded text-[11px] font-mono text-primary"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function FormattedResponse({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        if (line.startsWith("### ")) {
          return (
            <h4 key={idx} className="text-xs font-black uppercase tracking-wider text-primary pt-2">
              {renderInlineMarkdown(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3 key={idx} className="text-sm font-black tracking-tight text-foreground pt-2">
              {renderInlineMarkdown(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h2 key={idx} className="text-sm font-black tracking-tight text-foreground pt-2">
              {renderInlineMarkdown(line.slice(2))}
            </h2>
          );
        }
        if (/^[-*]\s+/.test(line.trim())) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-primary mt-1.5 w-1 h-1 rounded-full bg-primary shrink-0" />
              <span className="flex-1">{renderInlineMarkdown(line.trim().replace(/^[-*]\s+/, ""))}</span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(line.trim())) {
          const match = line.trim().match(/^(\d+\.)\s+(.*)$/);
          if (match) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="font-mono font-bold text-primary shrink-0">{match[1]}</span>
                <span className="flex-1">{renderInlineMarkdown(match[2])}</span>
              </div>
            );
          }
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function CopilotDrawer() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    open,
    setOpen,
    toggleOpen,
    messages,
    pendingPrompt,
    context,
    consumePendingPrompt,
    setMessages,
    clearMessages,
  } = useCopilotStore();

  const { openCompare, openSnowball } = useScreenerDialogStore();

  const [input, setInput] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);

  // Global Ctrl/Cmd + J shortcut
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleOpen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleOpen]);

  // Auto-scroll to bottom on new output
  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const sendPrompt = React.useCallback(
    async (promptText: string) => {
      const cleaned = promptText.trim();
      if (!cleaned || streaming) return;

      const userMsg: CopilotMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: cleaned,
        createdAt: Date.now(),
      };
      const assistantId = `a-${Date.now() + 1}`;
      const assistantPlaceholder: CopilotMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        toolEvents: [],
        uiActions: [],
        createdAt: Date.now(),
      };

      const historyForApi = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: "user" as const, content: cleaned },
      ];

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInput("");
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/copilot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForApi,
            context: {
              pathname,
              ...context,
            },
          }),
        });

        if (!res.ok || !res.body) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Request failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.trim()) continue;
            let event: any;
            try {
              event = JSON.parse(line);
            } catch {
              continue;
            }

            if (event.type === "text-delta" && event.delta) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + event.delta } : m
                )
              );
            } else if (event.type === "tool-start") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        toolEvents: [
                          ...(m.toolEvents ?? []),
                          {
                            id: event.toolCallId || `${event.toolName}-${Date.now()}`,
                            toolName: event.toolName,
                            status: "running",
                          },
                        ],
                      }
                    : m
                )
              );
            } else if (event.type === "tool-result") {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantId) return m;
                  const updatedEvents = (m.toolEvents ?? []).map((ev) =>
                    ev.id === event.toolCallId
                      ? { ...ev, status: "done" as const, summary: event.summary }
                      : ev
                  );
                  const nextActions = event.uiAction
                    ? [...(m.uiActions ?? []), event.uiAction as CopilotUiAction]
                    : m.uiActions ?? [];
                  return { ...m, toolEvents: updatedEvents, uiActions: nextActions };
                })
              );
            } else if (event.type === "error") {
              const errMsg = event.message || "Copilot error";
              toast.error(errMsg);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: m.content
                          ? `${m.content}\n\n**Error:** ${errMsg}`
                          : `**Error:** ${errMsg}`,
                        toolEvents: (m.toolEvents ?? []).map((ev) => ({
                          ...ev,
                          status: "done" as const,
                        })),
                      }
                    : m
                )
              );
            }
          }
        }

        // Ensure we never leave an empty stuck bubble if the stream closed without text
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content.trim()
              ? {
                  ...m,
                  content:
                    "No text response was returned by the model. Please check the server console or try rephrasing your question.",
                  toolEvents: (m.toolEvents ?? []).map((ev) => ({
                    ...ev,
                    status: "done" as const,
                  })),
                }
              : m
          )
        );
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          toast.error(err?.message || "Failed to reach AI Copilot");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId && !m.content
                ? { ...m, content: `Unable to complete request: ${err?.message || "Unknown error"}` }
                : m
            )
          );
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [streaming, messages, pathname, context, setMessages]
  );

  // Auto-submit pre-seeded prompt when triggered from contextual "Ask Copilot" buttons
  React.useEffect(() => {
    if (open && pendingPrompt && !streaming) {
      const next = consumePendingPrompt();
      if (next) sendPrompt(next);
    }
  }, [open, pendingPrompt, streaming, consumePendingPrompt, sendPrompt]);

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const handleUiAction = async (action: CopilotUiAction) => {
    if (action.type === "apply_screener_filters") {
      const params = new URLSearchParams({ mode: action.mode, ...action.params });
      router.push(`/?${params.toString()}`);
      setOpen(false);
      toast.success(`Applied ${action.mode.toUpperCase()} screener filters`);
    } else if (action.type === "open_comparison_duel") {
      if (pathname !== "/") router.push("/");
      openCompare(action.symbolA, action.symbolB);
      setOpen(false);
    } else if (action.type === "open_snowball_simulator") {
      if (pathname !== "/") router.push("/");
      openSnowball({
        ticker: action.ticker,
        yield: action.yieldPct,
        cagr: action.divCagr,
      });
      setOpen(false);
    } else if (action.type === "suggest_watchlist_add" && action.symbol) {
      const res = await addToWatchlist(action.symbol);
      if (res.success) {
        toast.success(`${action.symbol} added to Watchlist`);
        window.dispatchEvent(new Event("watchlist-updated"));
      } else {
        toast.error(res.error || `Failed to add ${action.symbol}`);
      }
    }
  };

  const renderActionIcon = (type: CopilotUiAction["type"]) => {
    if (type === "apply_screener_filters") return <SlidersHorizontal className="w-3 h-3" />;
    if (type === "open_comparison_duel") return <Scale className="w-3 h-3" />;
    if (type === "open_snowball_simulator") return <Coins className="w-3 h-3" />;
    return <Plus className="w-3 h-3" />;
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl p-0 flex flex-col bg-background/95 backdrop-blur-xl border-l border-border/60"
      >
        {/* Header */}
        <SheetHeader className="px-5 py-4 border-b border-border/50 bg-muted/10 shrink-0">
          <SheetTitle className="flex items-center justify-between pr-6">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-primary/10 border border-primary/20">
                <Sparkles className="w-4 h-4 text-primary" />
              </div>
              <div className="flex flex-col text-left">
                <span className="text-sm font-black uppercase tracking-wider text-foreground">
                  AI Investment Copilot
                </span>
                <span className="text-[10px] font-medium text-muted-foreground">
                  Grounded in live screener, portfolio &amp; news tools · Ctrl+J
                </span>
              </div>
            </div>
            {messages.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={clearMessages}
                disabled={streaming}
                title="Clear conversation"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </SheetTitle>
        </SheetHeader>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 custom-scrollbar">
          {messages.length === 0 ? (
            <div className="space-y-5 pt-4">
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
                  <Bot className="w-4 h-4" />
                  Quantitative Strategy &amp; Research Desk
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Ask me to screen stocks or ETFs, compare up to 4 assets, audit your portfolio&apos;s yield/beta/sector mix, simulate DRIP compounding, or lay out a complete core-satellite investment strategy.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  Starter Strategy Workflows
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => sendPrompt(item.prompt)}
                      className="text-left p-3 rounded-lg border border-border/50 bg-card/30 hover:bg-primary/5 hover:border-primary/40 transition-all group"
                    >
                      <div className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                        {item.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-3",
                  msg.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                {msg.role === "assistant" && (
                  <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-3.5 h-3.5 text-primary" />
                  </div>
                )}

                <div
                  className={cn(
                    "max-w-[88%] rounded-xl px-3.5 py-2.5 space-y-2.5",
                    msg.role === "user"
                      ? "bg-primary text-primary-foreground text-xs leading-relaxed"
                      : "bg-card/50 border border-border/50"
                  )}
                >
                  {msg.role === "assistant" && msg.toolEvents && msg.toolEvents.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pb-1 border-b border-border/30">
                      {msg.toolEvents.map((ev) => (
                        <Badge
                          key={ev.id}
                          variant="outline"
                          className="text-[10px] font-mono py-0.5 px-2 bg-background/60 border-border/50 flex items-center gap-1.5"
                        >
                          {ev.status === "running" ? (
                            <Loader2 className="w-2.5 h-2.5 animate-spin text-primary" />
                          ) : (
                            <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500" />
                          )}
                          <span className="font-semibold text-foreground">
                            {TOOL_LABELS[ev.toolName] || ev.toolName}
                          </span>
                          {ev.summary && (
                            <span className="text-muted-foreground">· {ev.summary}</span>
                          )}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {msg.role === "user" ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : msg.content ? (
                    <FormattedResponse content={msg.content} />
                  ) : streaming ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                      <span>Querying financial tools &amp; synthesizing strategy...</span>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      No response received.
                    </p>
                  )}

                  {msg.role === "assistant" && msg.uiActions && msg.uiActions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-border/30">
                      {msg.uiActions.map((act, i) => (
                        <Button
                          key={`${act.type}-${i}`}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleUiAction(act)}
                          className="h-7 px-2.5 text-[11px] font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                        >
                          {renderActionIcon(act.type)}
                          {act.label}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.role === "user" && (
                  <div className="w-7 h-7 rounded-lg bg-muted/60 border border-border/50 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-3.5 h-3.5 text-muted-foreground" />
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <div className="p-4 border-t border-border/50 bg-muted/10 shrink-0">
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendPrompt(input);
                }
              }}
              placeholder="Ask to analyze a ticker, audit your portfolio, or build a strategy..."
              className="min-h-[44px] max-h-32 resize-none text-xs bg-background/60 border-border/60"
              rows={2}
              disabled={streaming}
            />
            {streaming ? (
              <Button
                type="button"
                variant="destructive"
                size="icon"
                onClick={handleStop}
                className="h-10 w-10 shrink-0"
                title="Stop generating"
              >
                <Square className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                type="button"
                size="icon"
                onClick={() => sendPrompt(input)}
                disabled={!input.trim()}
                className="h-10 w-10 shrink-0"
                title="Send"
              >
                <Send className="w-4 h-4" />
              </Button>
            )}
          </div>
          <p className="text-[10px] text-muted-foreground/70 mt-2">
            Quantitative educational research only — not personalized fiduciary financial advice.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

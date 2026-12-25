"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { searchTickersForComparison } from "@/controllers/stock-data-controller";

export interface TickerSuggestion {
  symbol: string;
  name: string;
  type: "STOCK" | "ETF";
  sector: string;
}

interface TickerComboboxProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (symbol: string, item?: TickerSuggestion) => void;
  filterType?: "STOCK" | "ETF" | "ALL";
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  dropdownClassName?: string;
  showLoadButton?: boolean;
  loadButtonLabel?: string;
  loading?: boolean;
  disabled?: boolean;
}

export function TickerCombobox({
  value,
  onChange,
  onSelect,
  filterType = "ALL",
  placeholder = "e.g. VOO, AAPL",
  className,
  inputClassName,
  dropdownClassName,
  showLoadButton = true,
  loadButtonLabel = "Load",
  loading = false,
  disabled = false,
}: TickerComboboxProps) {
  const [debouncedQuery, setDebouncedQuery] = React.useState(value.trim());
  const [isOpen, setIsOpen] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(value.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [value]);

  const { data: suggestions = [], isFetching } = useQuery({
    queryKey: ["ticker-combobox", filterType, debouncedQuery],
    queryFn: () => searchTickersForComparison(debouncedQuery, filterType),
    enabled: debouncedQuery.length > 0 && isOpen,
    staleTime: 60_000,
  });

  React.useEffect(() => {
    setHighlightedIndex(-1);
  }, [suggestions]);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const commitSelection = (sym: string, item?: TickerSuggestion) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    onChange(clean);
    setIsOpen(false);
    onSelect(clean, item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      setHighlightedIndex((prev) =>
        suggestions.length > 0 ? (prev + 1) % suggestions.length : -1
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        suggestions.length > 0 ? (prev <= 0 ? suggestions.length - 1 : prev - 1) : -1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isOpen && highlightedIndex >= 0 && suggestions[highlightedIndex]) {
        const picked = suggestions[highlightedIndex];
        commitSelection(picked.symbol, picked);
      } else {
        commitSelection(value);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={cn("relative flex items-center gap-1.5", className)}>
      <div className="relative flex-1">
        <Input
          value={value}
          disabled={disabled}
          onChange={(e) => {
            onChange(e.target.value.toUpperCase());
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={cn(
            "font-mono uppercase font-bold text-sm bg-background/50 border-border/60",
            inputClassName
          )}
        />
        {isOpen && debouncedQuery.length > 0 && (suggestions.length > 0 || isFetching) && (
          <div
            className={cn(
              "absolute top-full mt-1 left-0 right-0 min-w-[240px] z-50 bg-popover border border-border/60 rounded-lg shadow-xl overflow-hidden max-h-52 overflow-y-auto custom-scrollbar",
              dropdownClassName
            )}
          >
            {isFetching && suggestions.length === 0 ? (
              <div className="px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin" />
                Searching...
              </div>
            ) : (
              suggestions.map((item, idx) => (
                <div
                  key={`${item.type}-${item.symbol}`}
                  className={cn(
                    "px-3 py-2 cursor-pointer flex items-center justify-between text-xs transition-colors",
                    idx === highlightedIndex ? "bg-accent/60" : "hover:bg-accent/40"
                  )}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitSelection(item.symbol, item);
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-primary">{item.symbol}</span>
                    <span className="text-muted-foreground truncate max-w-[140px]">
                      {item.name}
                    </span>
                  </div>
                  <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 shrink-0">
                    {item.type}
                  </Badge>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {showLoadButton && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || loading || !value.trim()}
          className="font-bold text-xs shrink-0"
          onClick={() => commitSelection(value)}
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : loadButtonLabel}
        </Button>
      )}
    </div>
  );
}

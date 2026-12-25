"use client";

import * as React from "react";
import {
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import type { ScreenerModeConfig } from "./screener-configs";

interface ScreenerFilterBarProps {
  config: ScreenerModeConfig;
  filters: Record<string, string>;
  onFilterChange: (key: string, value: string) => void;
  onApplyPreset: (presetId: string, presetFilters: Record<string, string>) => void;
  onResetFilters: () => void;
  activePresetId?: string | null;
}

export function ScreenerFilterBar({
  config,
  filters,
  onFilterChange,
  onApplyPreset,
  onResetFilters,
  activePresetId,
}: ScreenerFilterBarProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  const activeFilterCount = React.useMemo(() => {
    let count = 0;
    for (const group of config.filterGroups) {
      for (const field of group.fields) {
        const val = filters[field.key] ?? field.defaultValue;
        if (field.key === "minQuality") {
          if (val !== field.defaultValue && val !== "any") count++;
        } else if (val !== field.defaultValue) {
          count++;
        }
      }
    }
    return count;
  }, [config.filterGroups, filters]);

  return (
    <div className="w-full bg-card/20 backdrop-blur-md border border-border/60 rounded-none p-3.5 space-y-3">
      {/* Top Header Row: Presets & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <span className="text-[10px] uppercase font-black tracking-wider text-muted-foreground mr-1 shrink-0">
            Quick Scans:
          </span>
          {config.presets.map((preset) => {
            const Icon = preset.icon;
            const isActive = activePresetId === preset.id;
            return (
              <Button
                key={preset.id}
                variant={isActive ? "default" : "outline"}
                size="sm"
                onClick={() => onApplyPreset(preset.id, preset.filters)}
                title={preset.description}
                className={cn(
                  "h-7 px-2.5 text-xs font-bold rounded-none shrink-0 transition-all gap-1.5",
                  isActive
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-background/40 hover:bg-background/80 text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "w-3.5 h-3.5",
                    isActive ? "text-primary-foreground" : "text-primary"
                  )}
                />
                {preset.label}
              </Button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 ml-auto shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsOpen((prev) => !prev)}
            className={cn(
              "h-7 px-3 text-xs font-black uppercase rounded-none border gap-2 transition-all",
              isOpen || activeFilterCount > 0
                ? "border-primary/50 text-foreground bg-primary/10"
                : "text-muted-foreground bg-background/30 hover:bg-background/60"
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
            <span>{config.filterButtonLabel}</span>
            {activeFilterCount > 0 && (
              <Badge className="h-4 px-1.5 text-[9px] font-black bg-primary text-primary-foreground">
                {activeFilterCount}
              </Badge>
            )}
            {isOpen ? (
              <ChevronUp className="w-3 h-3 text-muted-foreground ml-1" />
            ) : (
              <ChevronDown className="w-3 h-3 text-muted-foreground ml-1" />
            )}
          </Button>

          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onResetFilters}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Collapsible Multi-Column Filter Grid */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-border/40 pt-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-1">
              {config.filterGroups.map((group) => (
                <div
                  key={group.id}
                  className="space-y-2 bg-background/20 p-2.5 border border-border/30"
                >
                  <div
                    className={cn(
                      "text-[10px] font-black uppercase tracking-wider flex items-center justify-between",
                      group.accentClass
                    )}
                  >
                    <span>{group.title}</span>
                  </div>

                  <div className="space-y-1.5">
                    {group.fields.map((field) => (
                      <div
                        key={field.key}
                        className="flex items-center justify-between text-[11px]"
                      >
                        <span className="text-muted-foreground font-medium">
                          {field.label}
                        </span>
                        <Select
                          value={filters[field.key] ?? field.defaultValue}
                          onValueChange={(v) => onFilterChange(field.key, v)}
                        >
                          <SelectTrigger className="w-[115px] h-7 text-[11px] font-semibold bg-background/50 border-border/40">
                            <SelectValue placeholder={field.placeholder} />
                          </SelectTrigger>
                          <SelectContent>
                            {field.options.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

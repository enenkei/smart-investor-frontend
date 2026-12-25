import { create } from "zustand";
import type { AnalysisResult } from "@/app/(dashboard)/(main)/_components/screener/analysis-dialog";

interface CompareDialogState {
  open: boolean;
  symbolA?: string;
  symbolB?: string;
}

interface SnowballDialogState {
  open: boolean;
  ticker?: string;
  yield?: number;
  cagr?: number;
}

interface OverlapDialogState {
  open: boolean;
  initialSymbol?: string;
}

interface AnalysisDialogState {
  open: boolean;
  analyzingSymbol: string | null;
  result: AnalysisResult | null;
  assetType: "STOCK" | "ETF" | null;
  cachedAt: string | null;
  rawRow: any | null;
}

interface ScreenerDialogStore {
  watchlistOpen: boolean;
  compare: CompareDialogState;
  snowball: SnowballDialogState;
  overlap: OverlapDialogState;
  analysis: AnalysisDialogState;

  setWatchlistOpen: (open: boolean) => void;

  openCompare: (symbolA?: string, symbolB?: string) => void;
  setCompareOpen: (open: boolean) => void;

  openSnowball: (params?: { ticker?: string; yield?: number; cagr?: number }) => void;
  setSnowballOpen: (open: boolean) => void;

  openOverlap: (initialSymbol?: string) => void;
  setOverlapOpen: (open: boolean) => void;

  startAnalysis: (symbol: string, assetType: "STOCK" | "ETF", rawRow?: any) => void;
  resolveAnalysis: (result: AnalysisResult | null, cachedAt?: string | null) => void;
  closeAnalysis: () => void;
}

export const useScreenerDialogStore = create<ScreenerDialogStore>((set) => ({
  watchlistOpen: false,
  compare: { open: false },
  snowball: { open: false },
  overlap: { open: false },
  analysis: {
    open: false,
    analyzingSymbol: null,
    result: null,
    assetType: null,
    cachedAt: null,
    rawRow: null,
  },

  setWatchlistOpen: (open) => set({ watchlistOpen: open }),

  openCompare: (symbolA, symbolB) =>
    set({ compare: { open: true, symbolA, symbolB } }),
  setCompareOpen: (open) =>
    set((state) => ({ compare: { ...state.compare, open } })),

  openSnowball: (params) =>
    set({
      snowball: {
        open: true,
        ticker: params?.ticker,
        yield: params?.yield,
        cagr: params?.cagr,
      },
    }),
  setSnowballOpen: (open) =>
    set((state) => ({ snowball: { ...state.snowball, open } })),

  openOverlap: (initialSymbol) =>
    set({ overlap: { open: true, initialSymbol } }),
  setOverlapOpen: (open) =>
    set((state) => ({ overlap: { ...state.overlap, open } })),

  startAnalysis: (symbol, assetType, rawRow) =>
    set({
      analysis: {
        open: true,
        analyzingSymbol: symbol,
        result: null,
        assetType,
        cachedAt: null,
        rawRow: rawRow ?? null,
      },
    }),
  resolveAnalysis: (result, cachedAt) =>
    set((state) => ({
      analysis: {
        ...state.analysis,
        analyzingSymbol: null,
        result,
        cachedAt: cachedAt ?? null,
      },
    })),
  closeAnalysis: () =>
    set({
      analysis: {
        open: false,
        analyzingSymbol: null,
        result: null,
        assetType: null,
        cachedAt: null,
        rawRow: null,
      },
    }),
}));

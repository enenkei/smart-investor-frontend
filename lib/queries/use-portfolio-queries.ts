"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getStrategies } from "@/lib/actions/strategies";
import { getInvestors } from "@/lib/actions/investors";
import { getUserAssets, getUserPortfolios } from "@/lib/actions/assets";
import { getWatchlist } from "@/controllers/stock-data-controller";

export const PORTFOLIO_QUERY_KEYS = {
  all: ["portfolio"] as const,
  strategies: ["portfolio", "strategies"] as const,
  investors: ["portfolio", "investors"] as const,
  userPortfolios: ["portfolio", "user-portfolios"] as const,
  userAssets: ["portfolio", "user-assets"] as const,
  watchlist: ["portfolio", "watchlist"] as const,
};

export function useStrategiesQuery() {
  return useQuery({
    queryKey: PORTFOLIO_QUERY_KEYS.strategies,
    queryFn: () => getStrategies(),
    staleTime: 1000 * 60 * 30, // 30 minutes
  });
}

export function useInvestorsQuery() {
  return useQuery({
    queryKey: PORTFOLIO_QUERY_KEYS.investors,
    queryFn: () => getInvestors(),
    staleTime: 1000 * 60 * 60, // 60 minutes
  });
}

export function useUserPortfoliosQuery() {
  return useQuery({
    queryKey: PORTFOLIO_QUERY_KEYS.userPortfolios,
    queryFn: () => getUserPortfolios(),
    staleTime: 1000 * 30, // 30 seconds
  });
}

export function useUserAssetsQuery() {
  return useQuery({
    queryKey: PORTFOLIO_QUERY_KEYS.userAssets,
    queryFn: () => getUserAssets(),
    staleTime: 1000 * 30, // 30 seconds
  });
}

export function useWatchlistQuery() {
  return useQuery({
    queryKey: PORTFOLIO_QUERY_KEYS.watchlist,
    queryFn: () => getWatchlist(),
    staleTime: 1000 * 30, // 30 seconds
  });
}

export function useInvalidatePortfolioQueries() {
  const queryClient = useQueryClient();

  const invalidateStrategies = useCallback(
    () => queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.strategies }),
    [queryClient]
  );

  const invalidateInvestors = useCallback(
    () => queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.investors }),
    [queryClient]
  );

  const invalidateUserPortfolios = useCallback(
    () => queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.userPortfolios }),
    [queryClient]
  );

  const invalidateUserAssets = useCallback(
    () => queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.userAssets }),
    [queryClient]
  );

  const invalidateWatchlist = useCallback(
    () => queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.watchlist }),
    [queryClient]
  );

  const invalidatePortfolioData = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.userPortfolios }),
        queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.userAssets }),
      ]),
    [queryClient]
  );

  const invalidateAll = useCallback(
    () => queryClient.invalidateQueries({ queryKey: PORTFOLIO_QUERY_KEYS.all }),
    [queryClient]
  );

  return {
    invalidateStrategies,
    invalidateInvestors,
    invalidateUserPortfolios,
    invalidateUserAssets,
    invalidateWatchlist,
    invalidatePortfolioData,
    invalidateAll,
  };
}

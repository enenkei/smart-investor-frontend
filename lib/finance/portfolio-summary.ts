export interface PortfolioPositionInput {
  symbol: string;
  shares: number;
  price: number | null;
  /** Optional average cost basis per share */
  avgCostBasis?: number | null;
  /** Percentage points (e.g. 3.5 = 3.5%) */
  dividendYieldPct: number | null;
  beta: number | null;
  sector: string;
}

export interface SectorWeight {
  sector: string;
  value: number;
  weightPct: number;
}

export interface PortfolioDiagnosticsSummary {
  totalValue: number;
  totalCostBasis: number;
  unrealizedGainDollars: number;
  unrealizedGainPct: number | null;
  weightedYieldPct: number;
  yieldOnCostPct: number | null;
  annualDividendIncome: number;
  weightedBeta: number | null;
  sectorWeights: SectorWeight[];
}

export interface WhatIfSimulationResult {
  before: PortfolioDiagnosticsSummary;
  after: PortfolioDiagnosticsSummary;
  addedValue: number;
  deltaYieldPct: number;
  deltaAnnualIncome: number;
  deltaBeta: number | null;
}

/**
 * Computes deterministic portfolio-level valuation, cost basis, unrealized P&L,
 * weighted dividend yield, yield on cost, annual passive income, weighted beta,
 * and sector concentration.
 */
export function computePortfolioSummary(
  positions: PortfolioPositionInput[]
): PortfolioDiagnosticsSummary {
  let totalValue = 0;
  let totalCostBasis = 0;
  let costBasisValueMatched = 0;
  let annualDividendIncome = 0;
  let betaWeightedSum = 0;
  let betaCoveredValue = 0;
  const sectorMap = new Map<string, number>();

  for (const pos of positions) {
    const shares = Number(pos.shares) || 0;
    const price = Number(pos.price) || 0;
    const value = Math.max(0, shares * price);
    if (value <= 0) continue;

    totalValue += value;

    const costBasisPerShare = pos.avgCostBasis != null ? Number(pos.avgCostBasis) : null;
    if (costBasisPerShare != null && Number.isFinite(costBasisPerShare) && costBasisPerShare > 0) {
      totalCostBasis += shares * costBasisPerShare;
      costBasisValueMatched += value;
    }

    if (pos.dividendYieldPct != null && Number.isFinite(pos.dividendYieldPct)) {
      annualDividendIncome += value * (pos.dividendYieldPct / 100);
    }

    if (pos.beta != null && Number.isFinite(pos.beta)) {
      betaWeightedSum += value * pos.beta;
      betaCoveredValue += value;
    }

    const sector = pos.sector?.trim() || "Other";
    sectorMap.set(sector, (sectorMap.get(sector) ?? 0) + value);
  }

  const weightedYieldPct =
    totalValue > 0 ? Number(((annualDividendIncome / totalValue) * 100).toFixed(2)) : 0;
  const yieldOnCostPct =
    totalCostBasis > 0 ? Number(((annualDividendIncome / totalCostBasis) * 100).toFixed(2)) : null;
  const unrealizedGainDollars =
    totalCostBasis > 0 ? Math.round(costBasisValueMatched - totalCostBasis) : 0;
  const unrealizedGainPct =
    totalCostBasis > 0
      ? Number((((costBasisValueMatched - totalCostBasis) / totalCostBasis) * 100).toFixed(2))
      : null;
  const weightedBeta =
    betaCoveredValue > 0 ? Number((betaWeightedSum / betaCoveredValue).toFixed(2)) : null;

  const sectorWeights: SectorWeight[] = Array.from(sectorMap.entries())
    .map(([sector, value]) => ({
      sector,
      value: Math.round(value),
      weightPct: totalValue > 0 ? Number(((value / totalValue) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.weightPct - a.weightPct);

  return {
    totalValue: Math.round(totalValue),
    totalCostBasis: Math.round(totalCostBasis),
    unrealizedGainDollars,
    unrealizedGainPct,
    weightedYieldPct,
    yieldOnCostPct,
    annualDividendIncome: Math.round(annualDividendIncome),
    weightedBeta,
    sectorWeights,
  };
}

/**
 * Simulates adding a candidate ticker + dollar allocation to an existing portfolio
 * and returns the before/after metrics and exact deltas.
 */
export function simulateWhatIfAddition(
  currentPositions: PortfolioPositionInput[],
  candidate: Omit<PortfolioPositionInput, "shares"> & { allocationDollars: number }
): WhatIfSimulationResult {
  const before = computePortfolioSummary(currentPositions);
  const price = candidate.price && candidate.price > 0 ? candidate.price : 100;
  const addedShares = candidate.allocationDollars > 0 ? candidate.allocationDollars / price : 0;

  const nextPositions: PortfolioPositionInput[] = [
    ...currentPositions,
    {
      symbol: candidate.symbol,
      shares: addedShares,
      price,
      avgCostBasis: price,
      dividendYieldPct: candidate.dividendYieldPct,
      beta: candidate.beta,
      sector: candidate.sector,
    },
  ];

  const after = computePortfolioSummary(nextPositions);

  return {
    before,
    after,
    addedValue: Math.round(candidate.allocationDollars),
    deltaYieldPct: Number((after.weightedYieldPct - before.weightedYieldPct).toFixed(2)),
    deltaAnnualIncome: after.annualDividendIncome - before.annualDividendIncome,
    deltaBeta:
      before.weightedBeta != null && after.weightedBeta != null
        ? Number((after.weightedBeta - before.weightedBeta).toFixed(2))
        : null,
  };
}

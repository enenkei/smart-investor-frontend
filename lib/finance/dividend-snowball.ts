export interface YearSnapshot {
  year: number;
  portfolioValue: number;
  totalContributed: number;
  annualDividends: number;
  monthlyDividends: number;
  yieldOnCostPct: number;
  cumulativeDividends: number;
  reinvestedGains: number;
  isCrossover: boolean;
}

export interface SnowballInput {
  startingPrincipal: number;
  monthlyContribution: number;
  /** Annual dividend yield in percentage points (e.g. 3.5 = 3.5%) */
  dividendYieldPct: number;
  /** Annual dividend growth CAGR in percentage points (e.g. 7.5 = 7.5%) */
  dividendGrowthRatePct: number;
  /** Expected annual price appreciation (or negative NAV decay) in percentage points */
  priceGrowthRatePct: number;
  years: number;
  dripEnabled: boolean;
}

export interface SnowballSimulationResult {
  schedule: YearSnapshot[];
  crossoverYear: number | null;
  finalPortfolioValue: number;
  finalAnnualDividends: number;
  finalMonthlyDividends: number;
  finalYieldOnCost: number;
  totalContributed: number;
  cumulativeDividends: number;
  dripBonusCapital: number;
}

/**
 * Deterministic monthly compounding & DRIP simulation engine.
 *
 * - Traditional equities (yield <= 10%): models share accumulation and per-share dividend CAGR.
 * - Ultra-high-yield option/covered-call funds (yield > 10%): distributions track current NAV
 *   to prevent unphysical exponential runaway when NAV decays.
 */
export function simulateDividendSnowball(input: SnowballInput): SnowballSimulationResult {
  const {
    startingPrincipal,
    monthlyContribution,
    dividendYieldPct,
    dividendGrowthRatePct,
    priceGrowthRatePct,
    years,
    dripEnabled,
  } = input;

  const schedule: YearSnapshot[] = [];
  let sharePrice = 100;
  let sharesOwned = startingPrincipal > 0 ? startingPrincipal / sharePrice : 0;
  let annualDividendPerShare = sharePrice * (dividendYieldPct / 100);

  let totalContributed = startingPrincipal;
  let cumulativeDividends = 0;
  let crossoverYear: number | null = null;
  const annualOutOfPocket = monthlyContribution * 12;

  const isHighYieldFund = dividendYieldPct > 10;
  const monthlyPriceGrowthRate =
    Math.pow(1 + Math.max(-0.95, priceGrowthRatePct / 100), 1 / 12) - 1;
  const annualDivGrowthMultiplier = 1 + Math.max(-0.95, dividendGrowthRatePct / 100);

  for (let y = 1; y <= years; y++) {
    if (y > 1 && !isHighYieldFund) {
      annualDividendPerShare *= annualDivGrowthMultiplier;
    }

    for (let m = 1; m <= 12; m++) {
      const currentMonthlyDivPerShare = isHighYieldFund
        ? (sharePrice * (dividendYieldPct / 100)) / 12
        : annualDividendPerShare / 12;

      const monthlyDiv = sharesOwned * currentMonthlyDivPerShare;
      cumulativeDividends += monthlyDiv;
      totalContributed += monthlyContribution;

      const cashToInvest = monthlyContribution + (dripEnabled ? monthlyDiv : 0);
      if (cashToInvest > 0 && sharePrice > 0) {
        sharesOwned += cashToInvest / sharePrice;
      }

      sharePrice *= 1 + monthlyPriceGrowthRate;
    }

    const portfolioValue = sharesOwned * sharePrice;
    const currentRunRateDivPerShare = isHighYieldFund
      ? sharePrice * (dividendYieldPct / 100)
      : annualDividendPerShare;
    const runRateAnnualDividends = sharesOwned * currentRunRateDivPerShare;
    const runRateMonthlyDividends = runRateAnnualDividends / 12;

    const isCrossover =
      annualOutOfPocket > 0 ? runRateAnnualDividends >= annualOutOfPocket : true;

    if (isCrossover && crossoverYear === null && annualOutOfPocket > 0) {
      crossoverYear = y;
    }

    const yieldOnCost =
      totalContributed > 0 ? (runRateAnnualDividends / totalContributed) * 100 : 0;
    const reinvestedGains = Math.max(0, portfolioValue - totalContributed);

    schedule.push({
      year: y,
      portfolioValue: Math.round(portfolioValue),
      totalContributed: Math.round(totalContributed),
      annualDividends: Math.round(runRateAnnualDividends),
      monthlyDividends: Math.round(runRateMonthlyDividends),
      yieldOnCostPct: Number(yieldOnCost.toFixed(2)),
      cumulativeDividends: Math.round(cumulativeDividends),
      reinvestedGains: Math.round(reinvestedGains),
      isCrossover,
    });
  }

  const last = schedule[schedule.length - 1] || {
    portfolioValue: 0,
    annualDividends: 0,
    monthlyDividends: 0,
    yieldOnCostPct: 0,
  };

  // Non-DRIP benchmark to compute DRIP bonus capital
  let nonDripSharePrice = 100;
  let nonDripShares = startingPrincipal > 0 ? startingPrincipal / nonDripSharePrice : 0;
  for (let y = 1; y <= years; y++) {
    for (let m = 1; m <= 12; m++) {
      if (monthlyContribution > 0 && nonDripSharePrice > 0) {
        nonDripShares += monthlyContribution / nonDripSharePrice;
      }
      nonDripSharePrice *= 1 + monthlyPriceGrowthRate;
    }
  }
  const nonDripFinalValue = nonDripShares * nonDripSharePrice;
  const dripBonusCapital = Math.max(0, last.portfolioValue - Math.round(nonDripFinalValue));

  return {
    schedule,
    crossoverYear,
    finalPortfolioValue: last.portfolioValue,
    finalAnnualDividends: last.annualDividends,
    finalMonthlyDividends: last.monthlyDividends,
    finalYieldOnCost: last.yieldOnCostPct,
    totalContributed,
    cumulativeDividends: Math.round(cumulativeDividends),
    dripBonusCapital,
  };
}

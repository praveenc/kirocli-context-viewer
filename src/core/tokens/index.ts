// Token estimation (spec section 5, NFR-M2). kiro-cli writes no token counts, so per-block tokens
// are estimated from characters. A real tokenizer can register for a model id later.

export interface EstimateContext {
  /** Characters per token implied by the latest breakdown, or the default before one exists. */
  ratio: number;
  model: string;
}

export interface TokenEstimator {
  readonly id: string;
  estimate(chars: number, ctx: EstimateContext): number;
}

/** The default ratio before any breakdown. The measured median is near 2.6 characters per token. */
export const DEFAULT_RATIO = 2.6;

/** Characters divided by the ratio from the latest anchor. */
export const calibrated: TokenEstimator = {
  id: "calibrated",
  estimate(chars, ctx) {
    const r = ctx.ratio > 0 && Number.isFinite(ctx.ratio) ? ctx.ratio : DEFAULT_RATIO;
    return chars / r;
  },
};

const registry = new Map<string, TokenEstimator>();

/** Register an estimator for one model id (normalized, for example "claude-opus-5.5"). */
export function registerEstimator(model: string, e: TokenEstimator): void {
  registry.set(model, e);
}

export function unregisterEstimator(model: string): void {
  registry.delete(model);
}

/** The estimator for a model: a registered one, else the calibrated default. */
export function estimatorFor(model: string): TokenEstimator {
  return registry.get(model) ?? calibrated;
}

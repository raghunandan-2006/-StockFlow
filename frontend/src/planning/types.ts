export type Score = {
  mae: number;
  rmse: number;
  bias: number;
  wape: number | null;
  n: number;
  improvement: number | null;
};
export type Item = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  active: boolean;
  total: string | null;
  observed: number;
  forecast: {
    method: string;
    daily: number[];
    test: { start?: string; end?: string; method?: string; scores?: Record<string, Score> };
    baseline?: string;
  };
  history: {
    date: string;
    observed: number | null;
    demand: number | null;
    stockout: boolean | null;
  }[];
  suppliers: { id: string; name: string; lead_days: number | null }[] | null;
  decision: string | null;
  order_id: string | null;
  advice: null | {
    reason: string | null;
    forecast?: string;
    revision: string;
    coverage: number;
    lead: number;
    available: string;
    usable: string;
    incoming: string;
    uncertain: string;
    safety: string;
    demand: string;
    pack: string;
    quantity: string;
    expected: string;
    horizon: number;
  };
};
export type Page = {
  run?: string;
  generated: string;
  cutoff: string;
  stale: boolean;
  synthetic: boolean;
  runs: { id: string; created_at: string }[];
  items: Item[];
  after: string | null;
};

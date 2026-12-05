export type InitResponse = {
  type: "init";
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: "increment";
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: "decrement";
  postId: string;
  count: number;
};

// RISK TEST 1 (temporary scaffolding).
export type RiskSnoovatarResponse = {
  type: "risk-snoovatar";
  username: string | null;
  snoovatarUrl: string | null;
};

// RISK TEST 2 (temporary scaffolding).
export type RiskRedisResponse = {
  type: "risk-redis";
  wrote: string;
  read: string | null;
  match: boolean;
  roundTripMs: number;
};

// RISK TEST 2 (temporary scaffolding).
export type RiskStatusResponse = {
  type: "risk-status";
  tick: number;
  tickLast: string | null;
  menuPing: string | null;
};

// RISK TEST 2 debugging (temporary scaffolding).
export type RiskJobsResponse = {
  type: "risk-jobs";
  count: number;
  jobs: { name: string; cron: string | null }[];
};

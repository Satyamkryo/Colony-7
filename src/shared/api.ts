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

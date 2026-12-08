export type Report = {
  id: string;
  kind: string;
  name?: string;
  category: string;
  description?: string;
  place?: string;
  occurred?: string;
  evidenceMode?: string;
  evidence?: { reason: string; observed: string[]; uncertain: string[] };
  job?: string;
  attempts?: number;
  processing?: "completed" | "running" | "failed" | "pending";
  closed?: boolean;
  withdrawnAt?: number;
  canWithdraw?: boolean;
  hasPhoto?: boolean;
};
export type Case = {
  id: string;
  role: "owner" | "finder";
  score: number;
  status: string;
  attempts: number;
  automaticAttemptsLeft: number;
  question: string | null;
  submittedAnswer?: string;
  instructions: string | null;
  codeExpires: number | null;
  completeness: number;
  created: number;
  recoveredAt?: number;
  lostReport: Report;
  foundReport: Report;
  factors: { label: string; value: number; weight: number; detail: string }[];
  contradictions: string[];
};
export type Notice = {
  id: string;
  caseId: string;
  text: string;
  read: boolean;
  at: number;
};
export type Event = {
  id: string;
  agent: string;
  status: string;
  summary: string;
  tool: string;
  start: number;
  at: number;
};
export type Workspace = {
  reports: Report[];
  cases: Case[];
  notices: Notice[];
  events: Event[];
};
export type Demo = {
  tokens: { owner: string; finder: string };
  scenario: string;
};

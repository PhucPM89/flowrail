export type CurveKind = 0 | 1 | 2 | 3;

export const CURVE_NAMES: Record<CurveKind, string> = {
  0: "Linear",
  1: "Cliff+Linear",
  2: "Milestone Tranche",
  3: "Exponential",
};

export type StreamStatus = 0 | 1 | 2 | 3 | 4;

export const STATUS_NAMES: Record<StreamStatus, string> = {
  0: "Active",
  1: "Paused",
  2: "Canceled",
  3: "Depleted",
  4: "Split",
};

export interface TrancheDTO {
  index: number;
  unlockAt: number;
  amount: string;
  requireApproval: boolean;
  approved: boolean;
  approvalVotes?: number;
}

export interface StreamDTO {
  id: number;
  parentId: number;
  splitDepth?: number;
  sender: string;
  recipient: string;
  assetKey: string;
  symbol: string;
  decimals: number;
  curveKind: CurveKind;
  curveName: string;
  deposit: string;
  withdrawn: string;
  refunded: string;
  splitOut: string;
  canceledVested?: string;
  remainingLocked: string;
  vestedNow: string;
  withdrawableNow: string;
  flowRatePerSec: string;
  progressBps: number;
  start: number;
  end: number;
  effectiveEnd: number;
  cliff: number;
  cliffAmount: string;
  power: number;
  pausedAt: number;
  totalPaused: number;
  status: StreamStatus;
  statusName: string;
  cancelable: boolean;
  cancelDeadline?: number;
  pausable: boolean;
  transferable: boolean;
  disableExternalCrank?: boolean;
  createdAt: number;
  canceledAt: number;
  committeeThreshold?: number;
  committeeMembers?: string[];
  memo: string;
  tranches: TrancheDTO[];
  chainNow: number;
}

export interface AssetAuditDTO {
  assetKey: string;
  symbol: string;
  decimals: number;
  totalDeposited: string;
  totalWithdrawn: string;
  totalRefunded: string;
  activeLocked: string;
  liveBalance: string;
  streamCount: number;
  solvent: boolean;
}

export interface ProtocolStatsDTO {
  realmAddr: string;
  realmPkgPath: string;
  chainNow: number;
  totalStreams: number;
  active: number;
  paused: number;
  canceled: number;
  depleted: number;
  split: number;
  assets: AssetAuditDTO[];
}

export interface UnlockCalendarDTO {
  assetKey: string;
  symbol: string;
  decimals: number;
  chainNow: number;
  activeStreams: number;
  totalLocked: string;
  claimableNow: string;
  next24h: string;
  next7d: string;
  next30d: string;
  next90d: string;
  beyond90d: string;
}

export interface GnoCallMessage {
  type: "/vm.m_call";
  value: {
    caller: string;
    send: string;
    max_deposit?: string;
    pkg_path: string;
    func: string;
    args: string[];
  };
}

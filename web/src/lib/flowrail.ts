export type CurveKind = 0 | 1 | 2 | 3;
export type StreamStatus = 0 | 1 | 2 | 3 | 4;

export interface TrancheDTO {
  index: number;
  unlockAt: number;
  amount: string;
  requireApproval: boolean;
  approved: boolean;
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

export const ONYX_CONFIG = {
  chainId: process.env.NEXT_PUBLIC_GNO_CHAIN_ID || "onyx-1",
  rpcUrl: process.env.NEXT_PUBLIC_GNO_RPC_URL || "https://rpc.onyx.testnets.gno.land",
  gnowebUrl: process.env.NEXT_PUBLIC_GNOWEB_URL || "https://onyx.testnets.gno.land",
  flowrailPkgPath:
    process.env.NEXT_PUBLIC_FLOWRAIL_PKG_PATH ||
    "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v3",
  flowdaoPkgPath:
    process.env.NEXT_PUBLIC_FLOWDAO_PKG_PATH ||
    "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowdao/v3",
  flowreceiptPkgPath:
    process.env.NEXT_PUBLIC_FLOWRECEIPT_PKG_PATH ||
    "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowreceipt",
  fusdPkgPath:
    process.env.NEXT_PUBLIC_FUSD_PKG_PATH ||
    "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowusd",
  fusdTokenKey:
    process.env.NEXT_PUBLIC_FUSD_TOKEN_KEY ||
    "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowusd.FUSD",
};

const FP_SCALE = 1_000_000_000n;

export function vestedAtBigInt(stream: StreamDTO, nowSec: number): bigint {
  if (stream.status === 2) return BigInt(stream.canceledVested ?? stream.withdrawn);
  if (stream.status === 4) return BigInt(stream.withdrawn);
  const deposit = BigInt(stream.deposit);
  if (stream.status === 3) return deposit;
  if (deposit <= 0n || stream.end <= stream.start) return 0n;

  let t = nowSec;
  if (stream.pausedAt > 0 && t > stream.pausedAt) t = stream.pausedAt;
  const eff = BigInt(Math.floor(t) - stream.totalPaused);
  const start = BigInt(stream.start);
  const end = BigInt(stream.end);

  switch (stream.curveKind) {
    case 0: {
      if (eff <= start) return 0n;
      if (eff >= end) return deposit;
      return (deposit * (eff - start)) / (end - start);
    }
    case 1: {
      const cliff = BigInt(stream.cliff);
      if (eff < cliff) return 0n;
      if (eff >= end) return deposit;
      const cliffAmt = BigInt(stream.cliffAmount || "0");
      if (cliffAmt === 0n) return (deposit * (eff - start)) / (end - start);
      if (end === cliff) return deposit;
      return cliffAmt + ((deposit - cliffAmt) * (eff - cliff)) / (end - cliff);
    }
    case 2: {
      let sum = 0n;
      for (const tr of stream.tranches) {
        if (eff >= BigInt(tr.unlockAt) && (!tr.requireApproval || tr.approved)) {
          sum += BigInt(tr.amount);
        }
      }
      return sum > deposit ? deposit : sum;
    }
    case 3: {
      if (eff <= start) return 0n;
      if (eff >= end) return deposit;
      const dur = end - start;
      const ratio = ((eff - start) * FP_SCALE) / dur;
      let powered = ratio;
      const pow = Math.max(2, Math.min(4, stream.power || 2));
      for (let i = 1; i < pow; i++) powered = (powered * ratio) / FP_SCALE;
      return (deposit * powered) / FP_SCALE;
    }
    default:
      return 0n;
  }
}

export function withdrawableAtBigInt(stream: StreamDTO, nowSec: number): bigint {
  if (stream.status === 3 || stream.status === 4) return 0n;
  const vested = vestedAtBigInt(stream, nowSec);
  const withdrawn = BigInt(stream.withdrawn);
  if (vested <= withdrawn) return 0n;
  const avail = vested - withdrawn;
  const rem = BigInt(stream.remainingLocked);
  return avail > rem ? rem : avail;
}

export function formatAmount(raw: string | bigint, decimals = 6, maxFrac = 4): string {
  const val = typeof raw === "bigint" ? raw : BigInt(raw || "0");
  if (decimals <= 0) return val.toString();
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = (abs % scale).toString().padStart(decimals, "0").slice(0, maxFrac);
  const wholeFmt = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${wholeFmt}.${frac}`;
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length <= 16) return addr;
  return `${addr.slice(0, 9)}...${addr.slice(-6)}`;
}

function encodeB64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeB64(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function parseQEvalString(raw: string): string {
  const trimmed = raw.trim();
  const s = trimmed.indexOf('"');
  const e = trimmed.lastIndexOf('"');
  if (s === -1 || e <= s) throw new Error("Unexpected qeval string");
  return JSON.parse(trimmed.slice(s, e + 1)) as string;
}

export async function abciQuery(rpcUrl: string, path: string, data: string): Promise<string> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "abci_query",
      params: { path, data: encodeB64(data) },
    }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || "RPC error");
  const resp = json.result?.response?.ResponseBase;
  if (resp?.Error) throw new Error(JSON.stringify(resp.Error));
  return resp?.Data ? decodeB64(resp.Data) : "";
}

export async function fetchLiveProtocolData(rpcUrl: string, pkgPath: string) {
  const [statsRaw, streamsRaw, renderMd] = await Promise.all([
    abciQuery(rpcUrl, "vm/qeval", `${pkgPath}.GetStatsJSON()`),
    abciQuery(rpcUrl, "vm/qeval", `${pkgPath}.ListStreamsJSON(0, 50)`),
    abciQuery(rpcUrl, "vm/qrender", `${pkgPath}:audit`),
  ]);
  const stats = JSON.parse(parseQEvalString(statsRaw)) as ProtocolStatsDTO;
  const streams = JSON.parse(parseQEvalString(streamsRaw)) as StreamDTO[];
  const calendars: UnlockCalendarDTO[] = [];
  for (const a of stats.assets) {
    try {
      const calRaw = await abciQuery(rpcUrl, "vm/qeval", `${pkgPath}.GetUnlockCalendarJSON("${a.assetKey}")`);
      calendars.push(JSON.parse(parseQEvalString(calRaw)) as UnlockCalendarDTO);
    } catch {
      // fallback if older v1 realm without GetUnlockCalendarJSON
    }
  }
  return { stats, streams, auditMarkdown: renderMd, calendars };
}

// ---- Adena Wallet Bridge ----

interface AdenaWindow extends Window {
  adena?: {
    AddEstablish: (name: string) => Promise<{ code: number; status: string; message?: string }>;
    GetAccount: () => Promise<{
      code: number;
      data?: { address: string; coins: string; chainId: string };
    }>;
    SwitchNetwork?: (chainId: string) => Promise<{ code: number }>;
    DoContract: (req: {
      messages: GnoCallMessage[];
      gasFee?: number;
      gasWanted?: number;
      memo?: string;
    }) => Promise<{ code: number; status: string; message?: string; data?: { hash?: string } }>;
  };
}

export async function connectAdena(): Promise<{ address: string; coins: string }> {
  const w = window as AdenaWindow;
  if (!w.adena) {
    throw new Error("Adena wallet extension not detected. Install from adena.app or use Sandbox Mode.");
  }
  await w.adena.AddEstablish("Flowrail");
  if (w.adena.SwitchNetwork) {
    try {
      await w.adena.SwitchNetwork(ONYX_CONFIG.chainId);
    } catch {
      // ignore if user already on network or older Adena version
    }
  }
  const acct = await w.adena.GetAccount();
  if (!acct.data?.address) throw new Error("Failed to read Adena account");
  return { address: acct.data.address, coins: acct.data.coins || "" };
}

export interface FlowDAOProposalDTO {
  id: number;
  memo: string;
  recipient: string;
  amountUgnot: string;
  votes: string;
  status: string;
  streamId: number;
}

export interface FlowDAOStateDTO {
  daoPkgPath: string;
  treasuryAddr: string;
  treasuryBalanceUgnot: string;
  members: number;
  quorum: number;
  hookActive?: boolean;
  streamedInCount?: number;
  streamedInTotal?: string;
  proposals: FlowDAOProposalDTO[];
  rawMarkdown: string;
}

export interface ReceiptNFTDTO {
  streamId: number;
  tokenId: string;
  owner: string;
  symbol: string;
  decimals: number;
  collateralGrade: boolean;
  remainingLocked: string;
  claimableNow: string;
  totalNpv: string;
  haircutBps: number;
  statusName: string;
}

export interface ReceiptVaultStateDTO {
  vaultAddr: string;
  vaultPkgPath: string;
  totalSupply: number;
  discountBps: number;
  receipts: ReceiptNFTDTO[];
}

export async function fetchLiveReceiptVault(
  rpcUrl: string,
  receiptPkgPath: string,
  discountBps = 1000
): Promise<ReceiptVaultStateDTO | null> {
  if (!receiptPkgPath) return null;
  try {
    const raw = await abciQuery(rpcUrl, "vm/qeval", `${receiptPkgPath}.GetVaultStateJSON(${discountBps})`);
    return JSON.parse(parseQEvalString(raw)) as ReceiptVaultStateDTO;
  } catch {
    return null;
  }
}

export async function fetchLiveDAOState(rpcUrl: string, daoPkgPath: string): Promise<FlowDAOStateDTO | null> {
  if (!daoPkgPath) return null;
  // Prefer deterministic JSON endpoint (v3+ flowdao), with graceful fallback to
  // Markdown parsing for live v2 flowdao (supports both 7-col v2 & 8-col v3 tables).
  try {
    const rawJson = await abciQuery(rpcUrl, "vm/qeval", `${daoPkgPath}.GetDAOStateJSON()`);
    const parsed = JSON.parse(parseQEvalString(rawJson)) as {
      daoPkgPath: string;
      treasuryAddr: string;
      treasuryBalanceUgnot: string;
      members: number;
      quorum: number;
      hookActive?: boolean;
      streamedInCount?: number;
      streamedInTotal?: string;
      proposals: {
        id: number;
        memo: string;
        recipient: string;
        amount: string;
        votes: string;
        status: string;
        streamId: number;
      }[];
    };
    return {
      daoPkgPath: parsed.daoPkgPath || daoPkgPath,
      treasuryAddr: parsed.treasuryAddr,
      treasuryBalanceUgnot: parsed.treasuryBalanceUgnot,
      members: parsed.members,
      quorum: parsed.quorum,
      hookActive: parsed.hookActive,
      streamedInCount: parsed.streamedInCount,
      streamedInTotal: parsed.streamedInTotal,
      proposals: parsed.proposals.map((p) => ({
        id: p.id,
        memo: p.memo,
        recipient: p.recipient,
        amountUgnot: p.amount,
        votes: p.votes,
        status: p.status,
        streamId: p.streamId,
      })),
      rawMarkdown: "",
    };
  } catch {
    // fallback to qrender for v2 flowdao on onyx-1
  }

  try {
    const md = await abciQuery(rpcUrl, "vm/qrender", `${daoPkgPath}:`);
    const addrMatch = md.match(/DAO Treasury Address:\*\*\s*`([^`]+)`/);
    const balMatch = md.match(/Live Treasury Balance:\*\*\s*`(\d+)\s*ugnot`/);
    const memMatch = md.match(/Members:\*\*\s*`(\d+)`/);
    const quoMatch = md.match(/Quorum:\*\*\s*`(\d+)`/);

    const proposals: FlowDAOProposalDTO[] = [];
    const lines = md.split("\n");
    for (const line of lines) {
      // 8-column (v3 with Asset column)
      const m8 = line.match(
        /^\|\s*#(\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*(\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|/
      );
      if (m8) {
        const streamMatch = m8[8].match(/#(\d+)/);
        proposals.push({
          id: Number(m8[1]),
          memo: m8[2].trim(),
          recipient: m8[4].trim(),
          amountUgnot: m8[5].trim(),
          votes: m8[6].trim(),
          status: m8[7].trim(),
          streamId: streamMatch ? Number(streamMatch[1]) : 0,
        });
        continue;
      }
      // 7-column (v2 live on onyx-1)
      const m7 = line.match(
        /^\|\s*#(\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*(\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|/
      );
      if (m7) {
        const streamMatch = m7[7].match(/#(\d+)/);
        proposals.push({
          id: Number(m7[1]),
          memo: m7[2].trim(),
          recipient: m7[3].trim(),
          amountUgnot: m7[4].trim(),
          votes: m7[5].trim(),
          status: m7[6].trim(),
          streamId: streamMatch ? Number(streamMatch[1]) : 0,
        });
      }
    }

    return {
      daoPkgPath,
      treasuryAddr: addrMatch ? addrMatch[1] : "",
      treasuryBalanceUgnot: balMatch ? balMatch[1] : "0",
      members: memMatch ? Number(memMatch[1]) : 1,
      quorum: quoMatch ? Number(quoMatch[1]) : 1,
      proposals,
      rawMarkdown: md,
    };
  } catch {
    return null;
  }
}

export function estimateTxGasAndDeposits(messages: GnoCallMessage[]): {
  messages: GnoCallMessage[];
  gasWanted: number;
  gasFee: number;
} {
  let totalGas = 0;
  const hydrated = messages.map((m) => {
    const fn = m.value.func;
    let msgGas = 15_000_000;
    let maxDep = "500000ugnot";

    if (fn === "BatchCreateLinear") {
      const count = Math.max(1, (m.value.args[0] || "").split(",").filter(Boolean).length);
      msgGas = 10_000_000 + count * 12_000_000;
      maxDep = `${Math.min(15_000_000, 1_500_000 + count * 1_100_000)}ugnot`;
    } else if (fn === "CreateTranche") {
      msgGas = 32_000_000;
      maxDep = "2500000ugnot";
    } else if (fn === "CreateLinear" || fn === "CreateCliff" || fn === "CreateExponential") {
      msgGas = 25_000_000;
      maxDep = "2500000ugnot";
    } else if (fn === "SplitStream") {
      msgGas = 28_000_000;
      maxDep = "2500000ugnot";
    } else if (fn === "ExecuteProposal") {
      msgGas = 26_000_000;
      maxDep = "2000000ugnot";
    } else if (fn === "WithdrawMax" || fn === "WithdrawFor" || fn === "Withdraw" || fn === "Cancel") {
      msgGas = 20_000_000;
      maxDep = "500000ugnot";
    } else if (fn === "Approve" || fn === "Faucet" || fn === "FundTreasury") {
      msgGas = 10_000_000;
      maxDep = "350000ugnot";
    } else if (fn === "Wrap" || fn === "UnwrapStream" || fn === "ClaimToOwner") {
      msgGas = 24_000_000;
      maxDep = "1500000ugnot";
    } else if (
      fn === "Pause" ||
      fn === "Resume" ||
      fn === "SetCancelDeadline" ||
      fn === "ApproveMilestone" ||
      fn === "TransferStream" ||
      fn === "ApproveOperator" ||
      fn === "TopUp" ||
      fn === "ProposeStream" ||
      fn === "ProposeGRC20Stream" ||
      fn === "EnableRevenueHook" ||
      fn === "Vote"
    ) {
      msgGas = 14_000_000;
      maxDep = "500000ugnot";
    }

    totalGas += msgGas;
    return {
      ...m,
      value: {
        max_deposit: maxDep,
        ...m.value,
      },
    };
  });

  const gasWanted = Math.max(12_000_000, totalGas);
  // onyx-1 block gas price = 1 ugnot / 1000 gas + 25% safety headroom (floor 0.025 GNOT)
  const gasFee = Math.max(25_000, Math.ceil((gasWanted / 1000) * 1.25));
  return { messages: hydrated, gasWanted, gasFee };
}

export async function broadcastAdena(messages: GnoCallMessage[], memo = "Flowrail"): Promise<string> {
  const w = window as AdenaWindow;
  if (!w.adena) throw new Error("Adena wallet not connected");
  const { messages: hydrated, gasWanted, gasFee } = estimateTxGasAndDeposits(messages);
  const res = await w.adena.DoContract({
    messages: hydrated,
    gasFee,
    gasWanted,
    memo,
  });
  if (res.code !== 0) {
    throw new Error(res.message || `Transaction rejected (code ${res.code})`);
  }
  return res.data?.hash || "submitted";
}

// ---- Deterministic Sandbox Seed Streams (for offline/pre-deploy exploration) ----

export function createSandboxData(nowSec: number): {
  stats: ProtocolStatsDTO;
  streams: StreamDTO[];
  auditMarkdown: string;
} {
  // Valid Gno bech32 addresses (pass crypto.AddressFromBech32 / address.IsValid)
  const dao = "g1d9h8vhmnv4hxgetjtas47h6lta047h6luvsmlf";
  const dev1 = "g1d9h8vhmjv4347v2lta047h6lta047h6lv2jfvy";
  const dev2 = "g1d9h8vhmjv4347vjlta047h6lta047h6l0wewdp";
  const sub = "g1d9h8vhmjv4347v6lta047h6lta047h6lw4854z";

  const streams: StreamDTO[] = [
    {
      id: 1,
      parentId: 0,
      sender: dao,
      recipient: dev1,
      assetKey: "ugnot",
      symbol: "GNOT",
      decimals: 6,
      curveKind: 0,
      curveName: "Linear",
      deposit: "120000000",
      withdrawn: "15000000",
      refunded: "0",
      splitOut: "0",
      remainingLocked: "105000000",
      vestedNow: "0",
      withdrawableNow: "0",
      flowRatePerSec: "1388",
      progressBps: 0,
      start: nowSec - 18000,
      end: nowSec + 68400,
      effectiveEnd: nowSec + 68400,
      cliff: 0,
      cliffAmount: "0",
      power: 0,
      pausedAt: 0,
      totalPaused: 0,
      status: 0,
      statusName: "Active",
      cancelable: true,
      pausable: true,
      transferable: true,
      createdAt: nowSec - 18000,
      canceledAt: 0,
      memo: "Q4 Core GnoVM Contributor Salary Stream",
      tranches: [],
      chainNow: nowSec,
    },
    {
      id: 2,
      parentId: 0,
      sender: dao,
      recipient: dev2,
      assetKey: "gno.land/r/flowrail/flowusd.FUSD",
      symbol: "FUSD",
      decimals: 6,
      curveKind: 1,
      curveName: "Cliff+Linear",
      deposit: "5000000000",
      withdrawn: "0",
      refunded: "0",
      splitOut: "0",
      remainingLocked: "5000000000",
      vestedNow: "0",
      withdrawableNow: "0",
      flowRatePerSec: "46296",
      progressBps: 0,
      start: nowSec - 25000,
      end: nowSec + 75000,
      effectiveEnd: nowSec + 75000,
      cliff: nowSec - 5000,
      cliffAmount: "1500000000",
      power: 0,
      pausedAt: 0,
      totalPaused: 0,
      status: 0,
      statusName: "Active",
      cancelable: true,
      pausable: false,
      transferable: true,
      createdAt: nowSec - 25000,
      canceledAt: 0,
      memo: "Security Audit Grant — 30% Cliff + Continuous Linear",
      tranches: [],
      chainNow: nowSec,
    },
    {
      id: 3,
      parentId: 0,
      sender: dao,
      recipient: dev1,
      assetKey: "gno.land/r/flowrail/flowusd.FUSD",
      symbol: "FUSD",
      decimals: 6,
      curveKind: 2,
      curveName: "Milestone Tranche",
      deposit: "4000000000",
      withdrawn: "1000000000",
      refunded: "0",
      splitOut: "0",
      remainingLocked: "3000000000",
      vestedNow: "0",
      withdrawableNow: "0",
      flowRatePerSec: "0",
      progressBps: 0,
      start: nowSec - 30000,
      end: nowSec + 90000,
      effectiveEnd: nowSec + 90000,
      cliff: 0,
      cliffAmount: "0",
      power: 0,
      pausedAt: 0,
      totalPaused: 0,
      status: 0,
      statusName: "Active",
      cancelable: true,
      pausable: false,
      transferable: true,
      createdAt: nowSec - 30000,
      canceledAt: 0,
      memo: "Milestone-Gated Protocol Grant Tranches",
      tranches: [
        { index: 0, unlockAt: nowSec - 15000, amount: "1000000000", requireApproval: false, approved: false },
        { index: 1, unlockAt: nowSec - 2000, amount: "1500000000", requireApproval: true, approved: false },
        { index: 2, unlockAt: nowSec + 60000, amount: "1500000000", requireApproval: true, approved: false },
      ],
      chainNow: nowSec,
    },
    {
      id: 4,
      parentId: 0,
      sender: dao,
      recipient: sub,
      assetKey: "ugnot",
      symbol: "GNOT",
      decimals: 6,
      curveKind: 3,
      curveName: "Exponential",
      deposit: "250000000",
      withdrawn: "0",
      refunded: "0",
      splitOut: "0",
      remainingLocked: "250000000",
      vestedNow: "0",
      withdrawableNow: "0",
      flowRatePerSec: "1900",
      progressBps: 0,
      start: nowSec - 40000,
      end: nowSec + 60000,
      effectiveEnd: nowSec + 60000,
      cliff: 0,
      cliffAmount: "0",
      power: 3,
      pausedAt: 0,
      totalPaused: 0,
      status: 0,
      statusName: "Active",
      cancelable: false,
      pausable: false,
      transferable: true,
      createdAt: nowSec - 40000,
      canceledAt: 0,
      memo: "Irrevocable Cubic (t^3) Long-Term Ecosystem Alignment",
      tranches: [],
      chainNow: nowSec,
    },
  ];

  const stats: ProtocolStatsDTO = {
    realmAddr: "g1flowrailcustodyrealm000000000000000000",
    realmPkgPath: ONYX_CONFIG.flowrailPkgPath || "gno.land/r/flowrail/flowrail",
    chainNow: nowSec,
    totalStreams: streams.length,
    active: streams.length,
    paused: 0,
    canceled: 0,
    depleted: 0,
    split: 0,
    assets: [
      {
        assetKey: "ugnot",
        symbol: "GNOT",
        decimals: 6,
        totalDeposited: "370000000",
        totalWithdrawn: "15000000",
        totalRefunded: "0",
        activeLocked: "355000000",
        liveBalance: "355000000",
        streamCount: 2,
        solvent: true,
      },
      {
        assetKey: "gno.land/r/flowrail/flowusd.FUSD",
        symbol: "FUSD",
        decimals: 6,
        totalDeposited: "9000000000",
        totalWithdrawn: "1000000000",
        totalRefunded: "0",
        activeLocked: "8000000000",
        liveBalance: "8000000000",
        streamCount: 2,
        solvent: true,
      },
    ],
  };

  const auditMarkdown = `# Flowrail — Live On-Chain Solvency & Accounting Audit

Verifies \`ActiveLocked == TotalDeposited - TotalWithdrawn - TotalRefunded == Sum(stream.RemainingLocked)\` and \`LiveCustodyBalance >= ActiveLocked\` for every asset.

| Asset | Deposited | Withdrawn | Refunded | Locked | Live Balance | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| GNOT | 370.00 GNOT | 15.00 GNOT | 0.00 GNOT | 355.00 GNOT | 355.00 GNOT | PASS (locked=355000000, live=355000000, surplus=0) |
| FUSD | 9000.00 FUSD | 1000.00 FUSD | 0.00 FUSD | 8000.00 FUSD | 8000.00 FUSD | PASS (locked=8000000000, live=8000000000, surplus=0) |`;

  return { stats, streams, auditMarkdown };
}

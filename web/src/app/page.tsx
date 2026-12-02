"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Wallet,
  ShieldCheck,
  Sparkles,
  Users,
  RefreshCw,
  Waves,
  ArrowUpRight,
  GitBranch,
  CheckCircle2,
  FlaskConical,
  Radio,
  Landmark,
  Award,
} from "lucide-react";
import {
  ONYX_CONFIG,
  ProtocolStatsDTO,
  StreamDTO,
  UnlockCalendarDTO,
  FlowDAOStateDTO,
  ReceiptVaultStateDTO,
  GnoCallMessage,
  broadcastAdena,
  connectAdena,
  createSandboxData,
  fetchLiveProtocolData,
  fetchLiveDAOState,
  fetchLiveReceiptVault,
  formatAmount,
  shortAddr,
  vestedAtBigInt,
  withdrawableAtBigInt,
} from "@/lib/flowrail";
import { CurveChart } from "@/components/CurveChart";
import { StreamDetailModal } from "@/components/StreamDetailModal";
import { CreateStreamPanel, CreateStreamPayload } from "@/components/CreateStreamPanel";
import { BatchPayrollPanel, BatchPayrollPayload } from "@/components/BatchPayrollPanel";
import { AuditPanel } from "@/components/AuditPanel";
import { FlowDAOPanel, DAOProposalFormPayload } from "@/components/FlowDAOPanel";
import { ReceiptVaultPanel } from "@/components/ReceiptVaultPanel";

type TabId = "explorer" | "create" | "batch" | "dao" | "vault" | "audit";

// Deterministic SSR epoch prevents Next.js static prerender vs client hydration mismatch;
// synced to real wall-clock immediately on client mount.
const FIXED_SSR_EPOCH = 1796160000;

export default function FlowrailApp() {
  const hasLiveConfig = Boolean(ONYX_CONFIG.flowrailPkgPath);
  const [mode, setMode] = useState<"live" | "sandbox">(hasLiveConfig ? "live" : "sandbox");
  const [tab, setTab] = useState<TabId>("explorer");
  const [filter, setFilter] = useState<"all" | "active" | "mine">("all");
  const [nowSec, setNowSec] = useState<number>(FIXED_SSR_EPOCH);
  const [clockOffsetSec, setClockOffsetSec] = useState<number>(0);
  const [walletAddr, setWalletAddr] = useState<string | null>(null);
  const [walletErr, setWalletErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const initialSandbox = useMemo(() => createSandboxData(FIXED_SSR_EPOCH), []);
  const [stats, setStats] = useState<ProtocolStatsDTO>(initialSandbox.stats);
  const [streams, setStreams] = useState<StreamDTO[]>(initialSandbox.streams);
  const [calendars, setCalendars] = useState<UnlockCalendarDTO[]>([]);
  const [daoState, setDaoState] = useState<FlowDAOStateDTO | null>(null);
  const [vaultState, setVaultState] = useState<ReceiptVaultStateDTO | null>(null);
  const [discountBps, setDiscountBps] = useState<number>(1000);
  const [auditMarkdown, setAuditMarkdown] = useState<string>(initialSandbox.auditMarkdown);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Sync clock on mount & tick smoothly (5x/sec) anchored to onyx-1 chainNow offset
  useEffect(() => {
    setNowSec(Date.now() / 1000 + clockOffsetSec);
    const id = setInterval(() => {
      setNowSec(Date.now() / 1000 + clockOffsetSec);
    }, 200);
    return () => clearInterval(id);
  }, [clockOffsetSec]);

  const refreshLive = useCallback(async () => {
    if (mode !== "live" || !ONYX_CONFIG.flowrailPkgPath) return;
    setLoading(true);
    try {
      const [data, dao, vault] = await Promise.all([
        fetchLiveProtocolData(ONYX_CONFIG.rpcUrl, ONYX_CONFIG.flowrailPkgPath),
        ONYX_CONFIG.flowdaoPkgPath
          ? fetchLiveDAOState(ONYX_CONFIG.rpcUrl, ONYX_CONFIG.flowdaoPkgPath)
          : Promise.resolve(null),
        ONYX_CONFIG.flowreceiptPkgPath
          ? fetchLiveReceiptVault(ONYX_CONFIG.rpcUrl, ONYX_CONFIG.flowreceiptPkgPath, discountBps)
          : Promise.resolve(null),
      ]);
      if (data.stats.chainNow > 0) {
        setClockOffsetSec(data.stats.chainNow - Date.now() / 1000);
      }
      setStats(data.stats);
      setStreams(data.streams);
      setCalendars(data.calendars);
      setAuditMarkdown(data.auditMarkdown);
      setDaoState(dao);
      setVaultState(vault);
    } catch (e) {
      setWalletErr(e instanceof Error ? e.message : "Failed to query Onyx RPC");
    } finally {
      setLoading(false);
    }
  }, [mode, discountBps]);

  useEffect(() => {
    if (mode === "live") {
      refreshLive();
      const poll = setInterval(refreshLive, 12000);
      return () => clearInterval(poll);
    } else {
      setClockOffsetSec(0);
      const sb = createSandboxData(Math.floor(Date.now() / 1000));
      setStats(sb.stats);
      setStreams(sb.streams);
      setAuditMarkdown(sb.auditMarkdown);
      setDaoState({
        daoPkgPath: "gno.land/r/sandbox/flowdao",
        treasuryAddr: "g1d9h8vhmnv4hxgetjtas47h6lta047h6luvsmlf",
        treasuryBalanceUgnot: "5000000",
        members: 3,
        quorum: 1,
        hookActive: true,
        streamedInCount: 1,
        streamedInTotal: "500000",
        proposals: [
          {
            id: 1,
            memo: "FlowDAO Core Contributor Grant — Cross-Realm Banker",
            recipient: "g1d9h8vhmjv4...",
            amountUgnot: "1000000",
            votes: "1/1",
            status: "Executed",
            streamId: 1,
          },
        ],
        rawMarkdown: "",
      });
      setVaultState({
        vaultAddr: "g1d9h8vhmjv4347v6lta047h6lta047h6lw4854z",
        vaultPkgPath: "gno.land/r/sandbox/flowreceipt",
        totalSupply: 1,
        discountBps,
        receipts: [
          {
            streamId: 4,
            tokenId: "4",
            owner: "g1d9h8vhmjv4347v6lta047h6lta047h6lw4854z",
            symbol: "GNOT",
            decimals: 6,
            collateralGrade: true,
            remainingLocked: "250000000",
            claimableNow: "16000000",
            totalNpv: "249980000",
            haircutBps: 1,
            statusName: "Active",
          },
        ],
      });
    }
  }, [mode, refreshLive]);

  const handleConnectWallet = async () => {
    setWalletErr(null);
    try {
      const acct = await connectAdena();
      setWalletAddr(acct.address);
    } catch (e) {
      setWalletErr(e instanceof Error ? e.message : String(e));
    }
  };

  // Helper to recompute sandbox stats whenever simulated streams change
  const syncSandboxStats = (nextStreams: StreamDTO[]) => {
    const byAsset = new Map<string, { sym: string; dec: number; dep: bigint; wit: bigint; ref: bigint; lock: bigint; cnt: number }>();
    for (const s of nextStreams) {
      const cur = byAsset.get(s.assetKey) || { sym: s.symbol, dec: s.decimals, dep: 0n, wit: 0n, ref: 0n, lock: 0n, cnt: 0 };
      if (s.parentId === 0) cur.dep += BigInt(s.deposit);
      cur.wit += BigInt(s.withdrawn);
      cur.ref += BigInt(s.refunded);
      cur.lock += BigInt(s.remainingLocked);
      cur.cnt += 1;
      byAsset.set(s.assetKey, cur);
    }
    setStats((prev) => ({
      ...prev,
      totalStreams: nextStreams.length,
      active: nextStreams.filter((x) => x.status === 0).length,
      paused: nextStreams.filter((x) => x.status === 1).length,
      canceled: nextStreams.filter((x) => x.status === 2).length,
      depleted: nextStreams.filter((x) => x.status === 3).length,
      split: nextStreams.filter((x) => x.status === 4).length,
      assets: Array.from(byAsset.entries()).map(([assetKey, a]) => ({
        assetKey,
        symbol: a.sym,
        decimals: a.dec,
        totalDeposited: a.dep.toString(),
        totalWithdrawn: a.wit.toString(),
        totalRefunded: a.ref.toString(),
        activeLocked: a.lock.toString(),
        liveBalance: a.lock.toString(),
        streamCount: a.cnt,
        solvent: a.dep - a.wit - a.ref === a.lock,
      })),
    }));
  };

  const requireWallet = (): string => {
    if (!walletAddr) throw new Error("Connect Adena wallet first to sign on Onyx testnet.");
    return walletAddr;
  };

  // ---- Action Handlers (Live Onyx via Adena OR Instant Sandbox Simulation) ----

  const handleWithdraw = async (id: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        { type: "/vm.m_call", value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "WithdrawMax", args: [String(id)] } },
      ]);
      await refreshLive();
      return;
    }
    const tNow = Math.floor(Date.now() / 1000);
    setStreams((prev) => {
      const next = prev.map((s) => {
        if (s.id !== id) return s;
        const avail = withdrawableAtBigInt(s, tNow);
        if (avail <= 0n) return s;
        const newWithdrawn = BigInt(s.withdrawn) + avail;
        const newLocked = BigInt(s.remainingLocked) - avail;
        return {
          ...s,
          withdrawn: newWithdrawn.toString(),
          remainingLocked: newLocked.toString(),
          status: newLocked === 0n ? (3 as const) : s.status,
          statusName: newLocked === 0n ? "Depleted" : s.statusName,
        };
      });
      syncSandboxStats(next);
      return next;
    });
  };

  const handleWithdrawFor = async (id: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        { type: "/vm.m_call", value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "WithdrawFor", args: [String(id)] } },
      ]);
      await refreshLive();
      return;
    }
    await handleWithdraw(id);
  };

  const handlePause = async (id: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        { type: "/vm.m_call", value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "Pause", args: [String(id)] } },
      ]);
      await refreshLive();
      return;
    }
    const tNow = Math.floor(Date.now() / 1000);
    setStreams((prev) => {
      const next = prev.map((s) =>
        s.id === id ? { ...s, pausedAt: tNow, status: 1 as const, statusName: "Paused" } : s
      );
      syncSandboxStats(next);
      return next;
    });
  };

  const handleResume = async (id: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        { type: "/vm.m_call", value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "Resume", args: [String(id)] } },
      ]);
      await refreshLive();
      return;
    }
    const tNow = Math.floor(Date.now() / 1000);
    setStreams((prev) => {
      const next = prev.map((s) => {
        if (s.id !== id) return s;
        const extra = s.pausedAt > 0 && tNow > s.pausedAt ? tNow - s.pausedAt : 0;
        const totalPaused = s.totalPaused + extra;
        return { ...s, pausedAt: 0, totalPaused, effectiveEnd: s.end + totalPaused, status: 0 as const, statusName: "Active" };
      });
      syncSandboxStats(next);
      return next;
    });
  };

  const handleCancel = async (id: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        { type: "/vm.m_call", value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "Cancel", args: [String(id)] } },
      ]);
      await refreshLive();
      return;
    }
    const tNow = Math.floor(Date.now() / 1000);
    setStreams((prev) => {
      const next = prev.map((s) => {
        if (s.id !== id) return s;
        const vested = vestedAtBigInt(s, tNow);
        const withdrawn = BigInt(s.withdrawn);
        const rem = BigInt(s.remainingLocked);
        const claimable = vested > withdrawn ? (vested - withdrawn > rem ? rem : vested - withdrawn) : 0n;
        const refund = rem - claimable;
        // Pull-Safe Cancel parity: refund unvested immediately, keep vested claimable locked for pull withdrawal
        return {
          ...s,
          canceledVested: (withdrawn + claimable).toString(),
          refunded: (BigInt(s.refunded) + refund).toString(),
          remainingLocked: claimable.toString(),
          pausedAt: 0,
          status: 2 as const,
          statusName: "Canceled",
          canceledAt: tNow,
        };
      });
      syncSandboxStats(next);
      return next;
    });
  };

  const handleApproveMilestone = async (id: number, trancheIdx: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        {
          type: "/vm.m_call",
          value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "ApproveMilestone", args: [String(id), String(trancheIdx)] },
        },
      ]);
      await refreshLive();
      return;
    }
    setStreams((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              tranches: s.tranches.map((tr) => (tr.index === trancheIdx ? { ...tr, approved: true } : tr)),
            }
          : s
      )
    );
  };

  const handleSplit = async (id: number, newRecipient: string, bps: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena([
        {
          type: "/vm.m_call",
          value: { caller, send: "", pkg_path: ONYX_CONFIG.flowrailPkgPath, func: "SplitStream", args: [String(id), newRecipient, String(bps)] },
        },
      ]);
      await refreshLive();
      return;
    }
    const tNow = Math.floor(Date.now() / 1000);
    setStreams((prev) => {
      const target = prev.find((x) => x.id === id);
      if (!target) return prev;
      const vested = vestedAtBigInt(target, tNow);
      const rem = BigInt(target.remainingLocked);
      const claimable = vested > BigInt(target.withdrawn) ? vested - BigInt(target.withdrawn) : 0n;
      const settled = claimable > rem ? rem : claimable;
      const unvested = rem - settled;
      if (unvested < 2n) return prev;

      const childAmt = (unvested * BigInt(bps)) / 10000n;
      const keepAmt = unvested - childAmt;
      const maxId = prev.reduce((m, x) => Math.max(m, x.id), 0);
      const segStart = Math.max(tNow, target.start);
      const segEnd = Math.max(segStart + 60, target.effectiveEnd);

      const updatedParent: StreamDTO = {
        ...target,
        withdrawn: (BigInt(target.withdrawn) + settled).toString(),
        splitOut: unvested.toString(),
        remainingLocked: "0",
        status: 4,
        statusName: "Split",
      };
      const mkChild = (newId: number, rec: string, amt: bigint, label: string): StreamDTO => ({
        ...target,
        id: newId,
        parentId: target.id,
        recipient: rec,
        curveKind: target.curveKind === 3 ? 3 : 0,
        curveName: target.curveKind === 3 ? "Exponential" : "Linear",
        deposit: amt.toString(),
        withdrawn: "0",
        refunded: "0",
        splitOut: "0",
        remainingLocked: amt.toString(),
        start: segStart,
        end: segEnd,
        effectiveEnd: segEnd,
        pausedAt: 0,
        totalPaused: 0,
        status: 0,
        statusName: "Active",
        memo: `${target.memo} (${label})`,
      });
      const next = [
        mkChild(maxId + 2, newRecipient, childAmt, `Split ${bps / 100}%`),
        mkChild(maxId + 1, target.recipient, keepAmt, `Retained ${(10000 - bps) / 100}%`),
        ...prev.map((x) => (x.id === id ? updatedParent : x)),
      ];
      syncSandboxStats(next);
      return next;
    });
  };

  const handleCreateStream = async (p: CreateStreamPayload) => {
    // Anchor to live onyx-1 chainNow to eliminate browser clock drift
    const start = mode === "live" && stats.chainNow > 0 ? stats.chainNow : Math.floor(Date.now() / 1000);
    const end = start + p.durationSec;
    const isNative = p.assetKey === "ugnot";

    if (mode === "live") {
      const caller = requireWallet();
      const msgs: GnoCallMessage[] = [];
      if (!isNative && ONYX_CONFIG.fusdPkgPath && stats.realmAddr) {
        msgs.push({
          type: "/vm.m_call",
          value: { caller, send: "", pkg_path: ONYX_CONFIG.fusdPkgPath, func: "Approve", args: [stats.realmAddr, p.amountRaw] },
        });
      }
      const send = isNative ? `${p.amountRaw}ugnot` : "";
      if (p.curveKind === 0) {
        msgs.push({
          type: "/vm.m_call",
          value: {
            caller,
            send,
            pkg_path: ONYX_CONFIG.flowrailPkgPath,
            func: "CreateLinear",
            args: [p.recipient, p.assetKey, p.amountRaw, String(start), String(end), String(p.cancelable), String(p.pausable), String(p.transferable), p.memo],
          },
        });
      } else if (p.curveKind === 1) {
        const cliff = start + Math.max(1, Math.round((p.durationSec * p.cliffPct) / 100));
        const cliffAmt = p.cliffLumpPct > 0 ? ((BigInt(p.amountRaw) * BigInt(p.cliffLumpPct)) / 100n).toString() : "0";
        msgs.push({
          type: "/vm.m_call",
          value: {
            caller,
            send,
            pkg_path: ONYX_CONFIG.flowrailPkgPath,
            func: "CreateCliff",
            args: [p.recipient, p.assetKey, p.amountRaw, String(start), String(cliff), cliffAmt, String(end), String(p.cancelable), String(p.pausable), String(p.transferable), p.memo],
          },
        });
      } else if (p.curveKind === 3) {
        msgs.push({
          type: "/vm.m_call",
          value: {
            caller,
            send,
            pkg_path: ONYX_CONFIG.flowrailPkgPath,
            func: "CreateExponential",
            args: [p.recipient, p.assetKey, p.amountRaw, String(start), String(end), String(p.power), String(p.cancelable), String(p.pausable), String(p.transferable), p.memo],
          },
        });
      } else {
        const sumPct = p.tranches.reduce((s, t) => s + t.amountPct, 0) || 100;
        let alloc = 0n;
        const dep = BigInt(p.amountRaw);
        const unlocks: string[] = [];
        const amts: string[] = [];
        const approvals: string[] = [];
        p.tranches.forEach((tr, i) => {
          const amt = i === p.tranches.length - 1 ? dep - alloc : (dep * BigInt(tr.amountPct)) / BigInt(sumPct);
          alloc += amt;
          unlocks.push(String(start + Math.max(1, Math.round((p.durationSec * tr.offsetPct) / 100))));
          amts.push(amt.toString());
          approvals.push(tr.requireApproval ? "1" : "0");
        });
        msgs.push({
          type: "/vm.m_call",
          value: {
            caller,
            send,
            pkg_path: ONYX_CONFIG.flowrailPkgPath,
            func: "CreateTranche",
            args: [p.recipient, p.assetKey, String(start), String(end), unlocks.join(","), amts.join(","), approvals.join(","), String(p.cancelable), String(p.transferable), p.memo],
          },
        });
      }
      await broadcastAdena(msgs, "Flowrail Create Stream");
      await refreshLive();
      setTab("explorer");
      return;
    }

    // Sandbox instant creation
    const dep = BigInt(p.amountRaw);
    const cliff = start + Math.max(1, Math.round((p.durationSec * p.cliffPct) / 100));
    const cliffAmt = p.cliffLumpPct > 0 ? ((dep * BigInt(p.cliffLumpPct)) / 100n).toString() : "0";
    const sumPct = p.tranches.reduce((s, t) => s + t.amountPct, 0) || 100;
    let alloc = 0n;
    const builtTranches =
      p.curveKind === 2
        ? p.tranches.map((tr, i) => {
            const amt = i === p.tranches.length - 1 ? dep - alloc : (dep * BigInt(tr.amountPct)) / BigInt(sumPct);
            alloc += amt;
            return {
              index: i,
              unlockAt: start + Math.max(1, Math.round((p.durationSec * tr.offsetPct) / 100)),
              amount: amt.toString(),
              requireApproval: tr.requireApproval,
              approved: false,
            };
          })
        : [];
    const names = ["Linear", "Cliff+Linear", "Milestone Tranche", "Exponential"];
    setStreams((prev) => {
      const nextId = prev.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      const created: StreamDTO = {
        id: nextId,
        parentId: 0,
        sender: walletAddr || "g1sandboxsender00000000000000000000001",
        recipient: p.recipient,
        assetKey: p.assetKey,
        symbol: p.symbol,
        decimals: p.decimals,
        curveKind: p.curveKind,
        curveName: names[p.curveKind],
        deposit: p.amountRaw,
        withdrawn: "0",
        refunded: "0",
        splitOut: "0",
        remainingLocked: p.amountRaw,
        vestedNow: "0",
        withdrawableNow: "0",
        flowRatePerSec: (dep / BigInt(Math.max(1, p.durationSec))).toString(),
        progressBps: 0,
        start,
        end,
        effectiveEnd: end,
        cliff: p.curveKind === 1 ? cliff : 0,
        cliffAmount: p.curveKind === 1 ? cliffAmt : "0",
        power: p.curveKind === 3 ? p.power : 0,
        pausedAt: 0,
        totalPaused: 0,
        status: 0,
        statusName: "Active",
        cancelable: p.cancelable,
        pausable: p.pausable,
        transferable: p.transferable,
        createdAt: start,
        canceledAt: 0,
        memo: p.memo,
        tranches: builtTranches,
        chainNow: start,
      };
      const next = [created, ...prev];
      syncSandboxStats(next);
      return next;
    });
    setTab("explorer");
  };

  const handleBatchPayroll = async (p: BatchPayrollPayload) => {
    const start = mode === "live" && stats.chainNow > 0 ? stats.chainNow : Math.floor(Date.now() / 1000);
    const end = start + p.durationSec;
    const total = p.amountsRaw.reduce((acc, a) => acc + BigInt(a), 0n).toString();
    const isNative = p.assetKey === "ugnot";

    if (mode === "live") {
      const caller = requireWallet();
      const msgs: GnoCallMessage[] = [];
      if (!isNative && ONYX_CONFIG.fusdPkgPath && stats.realmAddr) {
        msgs.push({
          type: "/vm.m_call",
          value: { caller, send: "", pkg_path: ONYX_CONFIG.fusdPkgPath, func: "Approve", args: [stats.realmAddr, total] },
        });
      }
      msgs.push({
        type: "/vm.m_call",
        value: {
          caller,
          send: isNative ? `${total}ugnot` : "",
          pkg_path: ONYX_CONFIG.flowrailPkgPath,
          func: "BatchCreateLinear",
          args: [p.recipients.join(","), p.amountsRaw.join(","), p.assetKey, String(start), String(end), "true", "true", "true", p.memo],
        },
      });
      await broadcastAdena(msgs, "Flowrail Batch Payroll");
      await refreshLive();
      setTab("explorer");
      return;
    }

    setStreams((prev) => {
      let nextId = prev.reduce((m, x) => Math.max(m, x.id), 0);
      const batch: StreamDTO[] = p.recipients.map((rec, i) => {
        nextId += 1;
        return {
          id: nextId,
          parentId: 0,
          sender: walletAddr || "g1sandboxdao00000000000000000000000001",
          recipient: rec,
          assetKey: p.assetKey,
          symbol: p.symbol,
          decimals: 6,
          curveKind: 0,
          curveName: "Linear",
          deposit: p.amountsRaw[i],
          withdrawn: "0",
          refunded: "0",
          splitOut: "0",
          remainingLocked: p.amountsRaw[i],
          vestedNow: "0",
          withdrawableNow: "0",
          flowRatePerSec: (BigInt(p.amountsRaw[i]) / BigInt(p.durationSec)).toString(),
          progressBps: 0,
          start,
          end,
          effectiveEnd: end,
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
          createdAt: start,
          canceledAt: 0,
          memo: p.memo,
          tranches: [],
          chainNow: start,
        };
      });
      const next = [...batch.reverse(), ...prev];
      syncSandboxStats(next);
      return next;
    });
    setTab("explorer");
  };

  const handleFaucetFusd = async () => {
    if (mode === "live") {
      const caller = requireWallet();
      if (!ONYX_CONFIG.fusdPkgPath) throw new Error("FUSD package path not configured");
      await broadcastAdena([
        { type: "/vm.m_call", value: { caller, send: "", pkg_path: ONYX_CONFIG.fusdPkgPath, func: "Faucet", args: ["1000000000"] } },
      ]);
      await refreshLive();
    }
  };

  const handleTopUp = async (id: number, addAmountRaw: string, isNative: boolean) => {
    if (mode === "live") {
      const caller = requireWallet();
      const msgs: GnoCallMessage[] = [];
      if (!isNative && ONYX_CONFIG.fusdPkgPath && stats.realmAddr) {
        msgs.push({
          type: "/vm.m_call",
          value: { caller, send: "", pkg_path: ONYX_CONFIG.fusdPkgPath, func: "Approve", args: [stats.realmAddr, addAmountRaw] },
        });
      }
      msgs.push({
        type: "/vm.m_call",
        value: {
          caller,
          send: isNative ? `${addAmountRaw}ugnot` : "",
          pkg_path: ONYX_CONFIG.flowrailPkgPath,
          func: "TopUp",
          args: [String(id), addAmountRaw],
        },
      });
      await broadcastAdena(msgs, "Flowrail TopUp");
      await refreshLive();
      return;
    }
    const add = BigInt(addAmountRaw);
    setStreams((prev) => {
      const next = prev.map((s) => {
        if (s.id !== id) return s;
        const dep = BigInt(s.deposit);
        const dur = BigInt(s.end - s.start);
        // Exact ceil(dur * add / dep) matching on-chain flowcurve.MulDivCeil
        const extraDur = Number((dur * add + dep - 1n) / dep);
        return {
          ...s,
          deposit: (dep + add).toString(),
          remainingLocked: (BigInt(s.remainingLocked) + add).toString(),
          end: s.end + extraDur,
          effectiveEnd: s.effectiveEnd + extraDur,
        };
      });
      syncSandboxStats(next);
      return next;
    });
  };

  const handleSetCancelDeadline = async (id: number, deadlineUnix: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowrailPkgPath,
              func: "SetCancelDeadline",
              args: [String(id), String(deadlineUnix)],
            },
          },
        ],
        "Flowrail SetCancelDeadline"
      );
      await refreshLive();
      return;
    }
    setStreams((prev) =>
      prev.map((s) => (s.id === id ? { ...s, cancelDeadline: deadlineUnix } : s))
    );
  };

  const handleTransferRecipient = async (id: number, newRecipient: string) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowrailPkgPath,
              func: "TransferStream",
              args: [String(id), newRecipient],
            },
          },
        ],
        "Flowrail TransferRecipient"
      );
      await refreshLive();
      return;
    }
    setStreams((prev) =>
      prev.map((s) => (s.id === id ? { ...s, recipient: newRecipient } : s))
    );
  };

  const handleFundTreasury = async (amountUgnot: string) => {
    if (mode === "live") {
      const caller = requireWallet();
      if (!ONYX_CONFIG.flowdaoPkgPath) throw new Error("FlowDAO package path not configured");
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: `${amountUgnot}ugnot`,
              pkg_path: ONYX_CONFIG.flowdaoPkgPath,
              func: "FundTreasury",
              args: [],
            },
          },
        ],
        "FlowDAO FundTreasury"
      );
      await refreshLive();
      return;
    }
    setDaoState((prev) =>
      prev
        ? { ...prev, treasuryBalanceUgnot: (BigInt(prev.treasuryBalanceUgnot) + BigInt(amountUgnot)).toString() }
        : prev
    );
  };

  const handleProposeDAOStream = async (p: DAOProposalFormPayload) => {
    if (mode === "live") {
      const caller = requireWallet();
      if (!ONYX_CONFIG.flowdaoPkgPath) throw new Error("FlowDAO package path not configured");
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowdaoPkgPath,
              func: "ProposeStream",
              args: [
                p.recipient,
                p.amountUgnot,
                String(p.durationSec),
                String(p.cancelable),
                String(p.cancelWindowSec),
                p.memo,
              ],
            },
          },
        ],
        "FlowDAO ProposeStream"
      );
      await refreshLive();
      return;
    }
    setDaoState((prev) => {
      if (!prev) return prev;
      const nextId = prev.proposals.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      return {
        ...prev,
        proposals: [
          {
            id: nextId,
            memo: p.memo,
            recipient: shortAddr(p.recipient),
            amountUgnot: p.amountUgnot,
            votes: `1/${prev.quorum}`,
            status: "Pending",
            streamId: 0,
          },
          ...prev.proposals,
        ],
      };
    });
  };

  const handleVoteDAO = async (proposalId: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: { caller, send: "", pkg_path: ONYX_CONFIG.flowdaoPkgPath, func: "Vote", args: [String(proposalId)] },
          },
        ],
        "FlowDAO Vote"
      );
      await refreshLive();
    }
  };

  const handleExecuteDAO = async (proposalId: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowdaoPkgPath,
              func: "ExecuteProposal",
              args: [String(proposalId)],
            },
          },
        ],
        "FlowDAO ExecuteProposal"
      );
      await refreshLive();
      return;
    }
    setDaoState((prev) =>
      prev
        ? {
            ...prev,
            proposals: prev.proposals.map((pr) =>
              pr.id === proposalId ? { ...pr, status: "Executed", streamId: 1 } : pr
            ),
          }
        : prev
    );
  };

  const handleWrapStream = async (streamId: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      if (!ONYX_CONFIG.flowreceiptPkgPath || !vaultState?.vaultAddr) {
        throw new Error("FlowReceipt vault not loaded yet");
      }
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowrailPkgPath,
              func: "ApproveOperator",
              args: [String(streamId), vaultState.vaultAddr],
            },
          },
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowreceiptPkgPath,
              func: "Wrap",
              args: [String(streamId)],
            },
          },
        ],
        "Flowrail Atomic Wrap -> $FLOWREC NFT"
      );
      await refreshLive();
      return;
    }
    const target = streams.find((x) => x.id === streamId);
    if (!target) throw new Error(`Stream #${streamId} not found`);
    setVaultState((prev) =>
      prev
        ? {
            ...prev,
            totalSupply: prev.totalSupply + 1,
            receipts: [
              {
                streamId: target.id,
                tokenId: String(target.id),
                owner: walletAddr || target.recipient,
                symbol: target.symbol,
                decimals: target.decimals,
                collateralGrade: !target.cancelable && !target.pausable && target.status === 0,
                remainingLocked: target.remainingLocked,
                claimableNow: withdrawableAtBigInt(target, Math.floor(nowSec)).toString(),
                totalNpv: target.remainingLocked,
                haircutBps: 0,
                statusName: target.statusName,
              },
              ...prev.receipts.filter((r) => r.streamId !== target.id),
            ],
          }
        : prev
    );
  };

  const handleClaimReceipt = async (streamId: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowreceiptPkgPath,
              func: "ClaimToOwner",
              args: [String(streamId)],
            },
          },
        ],
        "FlowReceipt ClaimToOwner"
      );
      await refreshLive();
      return;
    }
    await handleWithdraw(streamId);
  };

  const handleUnwrapReceipt = async (streamId: number) => {
    if (mode === "live") {
      const caller = requireWallet();
      await broadcastAdena(
        [
          {
            type: "/vm.m_call",
            value: {
              caller,
              send: "",
              pkg_path: ONYX_CONFIG.flowreceiptPkgPath,
              func: "UnwrapStream",
              args: [String(streamId)],
            },
          },
        ],
        "FlowReceipt UnwrapStream"
      );
      await refreshLive();
      return;
    }
    setVaultState((prev) =>
      prev
        ? {
            ...prev,
            totalSupply: Math.max(0, prev.totalSupply - 1),
            receipts: prev.receipts.filter((r) => r.streamId !== streamId),
          }
        : prev
    );
  };

  const filteredStreams = useMemo(() => {
    return streams.filter((s) => {
      if (filter === "active") return s.status === 0;
      if (filter === "mine") {
        if (!walletAddr) return false;
        return s.sender === walletAddr || s.recipient === walletAddr;
      }
      return true;
    });
  }, [streams, filter, walletAddr]);

  const selectedStream = useMemo(
    () => (selectedId !== null ? streams.find((s) => s.id === selectedId) || null : null),
    [streams, selectedId]
  );

  const allSolvent = stats.assets.every((a) => a.solvent);

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050811]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400">
              <Waves className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">Flowrail</span>
                <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
                  onyx-1
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Programmable Token Streaming · Milestone Vesting · DAO Payroll
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Live vs Sandbox switch */}
            <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                onClick={() => hasLiveConfig && setMode("live")}
                disabled={!hasLiveConfig}
                title={hasLiveConfig ? "Live Onyx Testnet RPC" : "Deploy realm & set NEXT_PUBLIC_FLOWRAIL_PKG_PATH to enable live Onyx RPC"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-[11px] transition ${
                  mode === "live"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "text-slate-500 hover:text-slate-300 disabled:opacity-40"
                }`}
              >
                <Radio className="h-3.5 w-3.5" /> Onyx Live
              </button>
              <button
                onClick={() => setMode("sandbox")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-[11px] transition ${
                  mode === "sandbox"
                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" /> Sandbox
              </button>
            </div>

            {mode === "live" && (
              <button
                onClick={refreshLive}
                className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
                title="Refresh Onyx state"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            )}

            <button
              onClick={handleConnectWallet}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              <Wallet className="h-4 w-4" />
              {walletAddr ? shortAddr(walletAddr) : "Connect Adena"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-7 space-y-6">
        {walletErr && (
          <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>{walletErr}</span>
            <button onClick={() => setWalletErr(null)} className="text-amber-400 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Hero Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Active Streams</div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-white">{stats.active}</span>
              <span className="font-mono text-xs text-slate-400">/ {stats.totalStreams} total</span>
            </div>
          </div>

          {stats.assets.slice(0, 2).map((a) => (
            <div key={a.assetKey} className="rounded-2xl border border-slate-800 bg-[#0B1120] p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                {a.symbol} Locked TVL
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
                {formatAmount(a.activeLocked, a.decimals, 2)}
                <span className="ml-1.5 text-xs text-slate-400">{a.symbol}</span>
              </div>
            </div>
          ))}

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <div className="text-[11px] uppercase tracking-wider text-emerald-400/80">
              On-Chain Solvency
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <span className="font-mono text-lg font-bold text-emerald-300">
                {allSolvent ? "VERIFIED 100%" : "CHECK AUDIT"}
              </span>
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <nav className="flex flex-wrap gap-2">
            {(
              [
                { id: "explorer", label: "Live Streams", icon: Activity },
                { id: "create", label: "Curve Studio", icon: Sparkles },
                { id: "batch", label: "DAO Batch Payroll", icon: Users },
                { id: "dao", label: "FlowDAO Treasury", icon: Landmark },
                { id: "vault", label: "Receipt Vault ($FLOWREC)", icon: Award },
                { id: "audit", label: "Audit & Unlock Calendar", icon: ShieldCheck },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    tab === item.id
                      ? "bg-emerald-500 text-slate-950"
                      : "border border-slate-800 bg-[#0B1120] text-slate-300 hover:border-slate-700 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {tab === "explorer" && (
            <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              {(["all", "active", "mine"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`rounded-lg px-3 py-1 capitalize ${
                    filter === f ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Tab Content */}
        {tab === "explorer" && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredStreams.length === 0 && (
              <div className="md:col-span-2 rounded-2xl border border-slate-800 bg-[#0B1120] p-10 text-center space-y-3">
                <p className="text-sm font-medium text-slate-300">
                  {filter === "mine" && !walletAddr
                    ? "Connect your Adena wallet to filter streams where you are Sender or Recipient."
                    : "No streams match the current filter."}
                </p>
                {filter === "mine" && !walletAddr && (
                  <button
                    onClick={handleConnectWallet}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <Wallet className="h-4 w-4" /> Connect Adena Wallet
                  </button>
                )}
              </div>
            )}
            {filteredStreams.map((s) => {
              const vested = vestedAtBigInt(s, nowSec);
              const withdrawable = withdrawableAtBigInt(s, nowSec);
              const deposit = BigInt(s.deposit || "1");
              const pct = deposit > 0n ? Number((vested * 10000n) / deposit) / 100 : 0;

              return (
                <div
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className="group cursor-pointer rounded-2xl border border-slate-800 bg-[#0B1120] p-5 transition hover:border-emerald-500/45 hover:bg-[#0D1426]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-emerald-400">#{s.id}</span>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {s.curveName}
                          {s.curveKind === 3 ? ` (t^${s.power})` : ""}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            s.status === 0
                              ? "bg-emerald-500/15 text-emerald-300"
                              : s.status === 1
                                ? "bg-amber-500/15 text-amber-300"
                                : s.status === 4
                                  ? "bg-sky-500/15 text-sky-300"
                                  : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {s.statusName}
                        </span>
                        {daoState?.treasuryAddr && s.sender === daoState.treasuryAddr && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300 border border-violet-500/30">
                            <Landmark className="h-3 w-3" /> FlowDAO
                          </span>
                        )}
                        {s.parentId > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                            <GitBranch className="h-3 w-3" /> from #{s.parentId}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-white line-clamp-1">
                        {s.memo || `${s.symbol} Stream`}
                      </h3>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:text-emerald-400 shrink-0" />
                  </div>

                  {/* Live Ticking Balance */}
                  <div className="mt-4 flex items-end justify-between">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Live Withdrawable
                      </div>
                      <div className="font-mono text-xl font-bold tabular-nums text-emerald-300">
                        {formatAmount(withdrawable, s.decimals, 4)}{" "}
                        <span className="text-xs font-normal text-slate-400">{s.symbol}</span>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs">
                      <div className="text-slate-200">{pct.toFixed(2)}% vested</div>
                      <div className="text-slate-500">
                        of {formatAmount(s.deposit, s.decimals, 2)} {s.symbol}
                      </div>
                    </div>
                  </div>

                  {/* Compact live SVG curve */}
                  <div className="mt-3 rounded-xl border border-slate-800/80 bg-[#070B14] px-2 py-1.5">
                    <CurveChart stream={s} nowSec={nowSec} height={90} compact />
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>From {shortAddr(s.sender)}</span>
                    <span>To {shortAddr(s.recipient)}</span>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {tab === "create" && <CreateStreamPanel nowSec={Math.floor(nowSec)} onSubmit={handleCreateStream} />}
        {tab === "batch" && <BatchPayrollPanel onSubmit={handleBatchPayroll} />}
        {tab === "dao" && (
          <FlowDAOPanel
            daoState={daoState}
            isLiveMode={mode === "live"}
            onFundTreasury={handleFundTreasury}
            onProposeStream={handleProposeDAOStream}
            onVoteProposal={handleVoteDAO}
            onExecuteProposal={handleExecuteDAO}
            onOpenStream={(streamId) => {
              setTab("explorer");
              setSelectedId(streamId);
            }}
          />
        )}
        {tab === "vault" && (
          <ReceiptVaultPanel
            vaultState={vaultState}
            streams={streams}
            isLiveMode={mode === "live"}
            discountBps={discountBps}
            onChangeDiscountBps={setDiscountBps}
            onWrapStream={handleWrapStream}
            onClaimToOwner={handleClaimReceipt}
            onUnwrapStream={handleUnwrapReceipt}
            onOpenStream={(streamId) => {
              setTab("explorer");
              setSelectedId(streamId);
            }}
          />
        )}
        {tab === "audit" && (
          <AuditPanel
            stats={stats}
            calendars={calendars}
            auditMarkdown={auditMarkdown}
            isLiveMode={mode === "live"}
            onFaucetFusd={handleFaucetFusd}
          />
        )}
      </main>

      {selectedStream && (
        <StreamDetailModal
          stream={selectedStream}
          nowSec={nowSec}
          isLiveMode={mode === "live"}
          daoTreasuryAddr={daoState?.treasuryAddr}
          onClose={() => setSelectedId(null)}
          onWithdraw={handleWithdraw}
          onWithdrawFor={handleWithdrawFor}
          onPause={handlePause}
          onResume={handleResume}
          onCancel={handleCancel}
          onApproveMilestone={handleApproveMilestone}
          onSplit={handleSplit}
          onTopUp={handleTopUp}
          onSetCancelDeadline={handleSetCancelDeadline}
          onTransferRecipient={handleTransferRecipient}
        />
      )}
    </div>
  );
}

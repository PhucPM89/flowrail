"use client";

import React, { useState } from "react";
import {
  X,
  ArrowDownToLine,
  Pause,
  Play,
  Ban,
  GitBranch,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import {
  StreamDTO,
  formatAmount,
  shortAddr,
  vestedAtBigInt,
  withdrawableAtBigInt,
  ONYX_CONFIG,
} from "@/lib/flowrail";
import { CurveChart } from "./CurveChart";

interface StreamDetailModalProps {
  stream: StreamDTO;
  nowSec: number;
  isLiveMode: boolean;
  onClose: () => void;
  onWithdraw: (id: number) => Promise<void>;
  onWithdrawFor: (id: number) => Promise<void>;
  onPause: (id: number) => Promise<void>;
  onResume: (id: number) => Promise<void>;
  onCancel: (id: number) => Promise<void>;
  onApproveMilestone: (id: number, trancheIdx: number) => Promise<void>;
  onSplit: (id: number, newRecipient: string, bps: number) => Promise<void>;
}

export function StreamDetailModal({
  stream,
  nowSec,
  isLiveMode,
  onClose,
  onWithdraw,
  onWithdrawFor,
  onPause,
  onResume,
  onCancel,
  onApproveMilestone,
  onSplit,
}: StreamDetailModalProps) {
  const [busy, setBusy] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitRecipient, setSplitRecipient] = useState("g1d9h8vhmjv4347dzlta047h6lta047h6lnsnrf0");
  const [splitPct, setSplitPct] = useState(30);
  const [feedback, setFeedback] = useState<string | null>(null);

  const vested = vestedAtBigInt(stream, nowSec);
  const withdrawable = withdrawableAtBigInt(stream, nowSec);
  const deposit = BigInt(stream.deposit || "1");
  const pct = deposit > 0n ? Number((vested * 10000n) / deposit) / 100 : 0;

  const runAction = async (fn: () => Promise<void>, label: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      setFeedback(`${label} confirmed`);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const gnowebStreamUrl =
    isLiveMode && ONYX_CONFIG.flowrailPkgPath
      ? `${ONYX_CONFIG.gnowebUrl}/${ONYX_CONFIG.flowrailPkgPath.replace(/^gno\.land\//, "")}:stream/${stream.id}`
      : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0B1120] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-800/80 px-6 py-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                STREAM #{stream.id}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {stream.curveName}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                {stream.statusName}
              </span>
              {stream.parentId > 0 && (
                <span className="text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                  Split of #{stream.parentId}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white">
              {stream.memo || `${stream.symbol} Payment Stream`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {gnowebStreamUrl && (
              <a
                href={gnowebStreamUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
              >
                gnoweb <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Live Ticking Balance Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
              <div className="text-[11px] uppercase tracking-wider text-emerald-400/80">
                Withdrawable Now (Live)
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-300">
                {formatAmount(withdrawable, stream.decimals, 4)}
                <span className="ml-1.5 text-xs text-emerald-400/80">{stream.symbol}</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Total Vested ({pct.toFixed(2)}%)
              </div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
                {formatAmount(vested, stream.decimals, 4)}
                <span className="ml-1.5 text-xs text-slate-400">/ {formatAmount(stream.deposit, stream.decimals, 2)}</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Custody Remaining
              </div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-200">
                {formatAmount(stream.remainingLocked, stream.decimals, 4)}
                <span className="ml-1.5 text-xs text-slate-400">{stream.symbol}</span>
              </div>
            </div>
          </div>

          {/* Interactive SVG Vesting Curve */}
          <div className="rounded-xl border border-slate-800 bg-[#070B14] p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-300">
                Deterministic On-Chain Curve ({stream.curveName}
                {stream.curveKind === 3 ? ` · t^${stream.power}` : ""})
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {shortAddr(stream.sender)} → {shortAddr(stream.recipient)}
              </span>
            </div>
            <CurveChart stream={stream} nowSec={nowSec} height={190} />
          </div>

          {/* Milestone Tranches if CurveTranche */}
          {stream.curveKind === 2 && stream.tranches.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Milestone Tranches
              </div>
              <div className="divide-y divide-slate-800/80">
                {stream.tranches.map((tr) => {
                  const timeReached = nowSec >= tr.unlockAt;
                  const unlocked = timeReached && (!tr.requireApproval || tr.approved);
                  return (
                    <div key={tr.index} className="flex items-center justify-between py-2.5 text-sm">
                      <div className="flex items-center gap-2.5">
                        {unlocked ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Clock className="h-4 w-4 text-amber-400" />
                        )}
                        <div>
                          <div className="font-mono text-white">
                            Milestone #{tr.index + 1}: {formatAmount(tr.amount, stream.decimals, 2)} {stream.symbol}
                          </div>
                          <div className="text-xs text-slate-400">
                            Unlock {new Date(tr.unlockAt * 1000).toLocaleString()} ·{" "}
                            {tr.requireApproval
                              ? tr.approved
                                ? "Sender Approved"
                                : "Requires Sender Sign-Off"
                              : "Time-Based"}
                          </div>
                        </div>
                      </div>
                      {tr.requireApproval && !tr.approved && stream.status === 0 && (
                        <button
                          disabled={busy}
                          onClick={() => runAction(() => onApproveMilestone(stream.id, tr.index), `Approve Milestone #${tr.index + 1}`)}
                          className="rounded-lg bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                        >
                          Approve Milestone
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Buttons (including Pull-Safe Claim after Cancel & Permissionless Cranker) */}
          {(stream.status === 0 || stream.status === 1 || (stream.status === 2 && withdrawable > 0n)) && (
            <div className="flex flex-wrap gap-2.5">
              <button
                disabled={busy || withdrawable <= 0n}
                onClick={() => runAction(() => onWithdraw(stream.id), "Withdraw Max")}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                <ArrowDownToLine className="h-4 w-4" />
                Withdraw Max
              </button>

              <button
                disabled={busy || withdrawable <= 0n}
                onClick={() => runAction(() => onWithdrawFor(stream.id), "WithdrawFor (Cranker)")}
                title="Permissionless cranker: anyone can push vested funds directly to the recipient"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
              >
                <ArrowDownToLine className="h-4 w-4" />
                Crank Payout (WithdrawFor)
              </button>

              {stream.transferable && stream.status === 0 && stream.curveKind !== 2 && (
                <button
                  disabled={busy}
                  onClick={() => setSplitOpen((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm font-medium text-sky-300 hover:bg-sky-500/20"
                >
                  <GitBranch className="h-4 w-4" />
                  Split Future Stream
                </button>
              )}

              {stream.pausable && stream.status === 0 && (
                <button
                  disabled={busy}
                  onClick={() => runAction(() => onPause(stream.id), "Pause Stream")}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-200 hover:bg-slate-700"
                >
                  <Pause className="h-4 w-4" /> Pause
                </button>
              )}

              {stream.pausable && stream.status === 1 && (
                <button
                  disabled={busy}
                  onClick={() => runAction(() => onResume(stream.id), "Resume Stream")}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-sm text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Play className="h-4 w-4" /> Resume
                </button>
              )}

              {stream.cancelable && (stream.status === 0 || stream.status === 1) && (
                <button
                  disabled={busy}
                  onClick={() => runAction(() => onCancel(stream.id), "Pull-Safe Cancel")}
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300 hover:bg-rose-500/20"
                >
                  <Ban className="h-4 w-4" /> Cancel (Pull-Safe)
                </button>
              )}
            </div>
          )}

          {/* Composable Stream Splitter Sub-panel */}
          {splitOpen && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-sky-200">
                  Composable Future-Stream Splitter
                </div>
                <span className="text-xs font-mono text-sky-400">{splitPct}% → New Recipient</span>
              </div>
              <p className="text-xs text-slate-400">
                Atomically settles your accrued balance and splits {splitPct}% of remaining unvested flow into a live
                child stream with zero extra deposit and exact conservation of funds.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">Sub-Recipient Address (`g1...`)</label>
                  <input
                    value={splitRecipient}
                    onChange={(e) => setSplitRecipient(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Allocation ({splitPct}%)</label>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={5}
                    value={splitPct}
                    onChange={(e) => setSplitPct(Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </div>
              </div>
              <button
                disabled={busy}
                onClick={() =>
                  runAction(() => onSplit(stream.id, splitRecipient.trim(), splitPct * 100), `Split ${splitPct}%`)
                }
                className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                Confirm On-Chain Split ({splitPct * 100} bps)
              </button>
            </div>
          )}

          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-200 font-mono">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              {feedback}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

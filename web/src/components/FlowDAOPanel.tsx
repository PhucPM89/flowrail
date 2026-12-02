"use client";

import React, { useState } from "react";
import { Landmark, PlusCircle, Vote, PlayCircle, ExternalLink, Coins, ShieldCheck, ArrowUpRight } from "lucide-react";
import { FlowDAOStateDTO, ONYX_CONFIG, formatAmount, shortAddr } from "@/lib/flowrail";

export interface DAOProposalFormPayload {
  recipient: string;
  amountUgnot: string;
  durationSec: number;
  cancelable: boolean;
  cancelWindowSec: number;
  memo: string;
}

interface FlowDAOPanelProps {
  daoState: FlowDAOStateDTO | null;
  isLiveMode: boolean;
  onFundTreasury: (amountUgnot: string) => Promise<void>;
  onProposeStream: (payload: DAOProposalFormPayload) => Promise<void>;
  onVoteProposal: (proposalId: number) => Promise<void>;
  onExecuteProposal: (proposalId: number) => Promise<void>;
  onOpenStream: (streamId: number) => void;
}

export function FlowDAOPanel({
  daoState,
  isLiveMode,
  onFundTreasury,
  onProposeStream,
  onVoteProposal,
  onExecuteProposal,
  onOpenStream,
}: FlowDAOPanelProps) {
  const [fundGnot, setFundGnot] = useState("1.0");
  const [recipient, setRecipient] = useState("g1d9h8vhmjv4347v2lta047h6lta047h6lv2jfvy");
  const [amountGnot, setAmountGnot] = useState("0.5");
  const [durationDays, setDurationDays] = useState(7);
  const [cancelWindowDays, setCancelWindowDays] = useState(3);
  const [cancelable, setCancelable] = useState(true);
  const [memo, setMemo] = useState("FlowDAO Contributor Grant (Cross-Realm Banker)");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const gnowebDaoUrl =
    isLiveMode && ONYX_CONFIG.flowdaoPkgPath
      ? `${ONYX_CONFIG.gnowebUrl}/${ONYX_CONFIG.flowdaoPkgPath.replace(/^gno\.land\//, "")}`
      : null;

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

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountUgnot = String(Math.max(1, Math.round(Number(amountGnot) * 1_000_000)));
    await runAction(
      () =>
        onProposeStream({
          recipient: recipient.trim(),
          amountUgnot,
          durationSec: Math.max(60, Math.round(durationDays * 86400)),
          cancelable,
          cancelWindowSec: cancelable ? Math.max(0, Math.round(cancelWindowDays * 86400)) : 0,
          memo: memo.trim(),
        }),
      "DAO Stream Proposal Submitted"
    );
  };

  return (
    <div className="space-y-6">
      {/* DAO Header & Treasury KPIs */}
      <div className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-violet-950/30 via-[#0B1120] to-[#0B1120] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 border border-violet-500/30 px-2.5 py-1 text-[11px] font-mono text-violet-300">
              <Landmark className="h-3.5 w-3.5" /> Cross-Realm Capability Composability
            </div>
            <h2 className="text-lg font-semibold text-white">FlowDAO — On-Chain Governance & Treasury Realm</h2>
            <p className="text-xs text-slate-400 max-w-2xl">
              Independent DAO realm holding native <code className="text-slate-200">ugnot</code>. Proposals validate schedules with{" "}
              <code className="text-emerald-300">flowcurve</code> and execute by minting a transient{" "}
              <code className="text-violet-300">banker.NewBanker(BankerTypeRealmSend, cur)</code> capability into{" "}
              <code className="text-emerald-300">flowrail/v2.CreateLinearFromRealm</code> (validated via{" "}
              <code className="text-violet-300">banker.IsCanonical</code>).
            </p>
          </div>
          {gnowebDaoUrl && (
            <a
              href={gnowebDaoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3.5 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
            >
              Open FlowDAO on gnoweb <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">DAO Treasury Balance</div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-300">
              {formatAmount(daoState?.treasuryBalanceUgnot || "0", 6, 4)}{" "}
              <span className="text-xs text-slate-400">GNOT</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Typed Go StreamReceiver Hook</div>
            <div className="mt-1 font-mono text-sm font-semibold text-violet-300">
              {daoState?.hookActive ? "ACTIVE (Zero-ABI)" : "Inactive"}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400">
              {daoState?.streamedInCount ?? 0} settlements · {formatAmount(daoState?.streamedInTotal || "0", 6, 2)} GNOT in
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Council Members / Quorum</div>
            <div className="mt-1 font-mono text-xl font-bold text-white">
              {daoState?.members ?? 1} <span className="text-xs text-slate-400">/ quorum {daoState?.quorum ?? 1}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Fund DAO Treasury</div>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                type="number"
                min="0.1"
                step="any"
                value={fundGnot}
                onChange={(e) => setFundGnot(e.target.value)}
                className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <button
                disabled={busy}
                onClick={() => {
                  const raw = String(Math.max(1, Math.round(Number(fundGnot) * 1_000_000)));
                  runAction(() => onFundTreasury(raw), `Fund Treasury +${fundGnot} GNOT`);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50"
              >
                <Coins className="h-3.5 w-3.5" /> Fund
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid: Proposals Table + Propose New Cross-Realm Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Governance Stream Proposals</h3>
            <span className="font-mono text-xs text-slate-400">
              {daoState?.proposals.length || 0} proposal(s)
            </span>
          </div>

          {!daoState || daoState.proposals.length === 0 ? (
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No proposals yet. Submit a contributor stream proposal to execute a cross-realm canonical banker stream.
            </div>
          ) : (
            <div className="space-y-3">
              {daoState.proposals.map((p) => {
                const isExecuted = p.status.toLowerCase().includes("executed");
                const isCanceled = p.status.toLowerCase().includes("cancel");
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-violet-300">PROPOSAL #{p.id}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            isExecuted
                              ? "bg-emerald-500/15 text-emerald-300"
                              : isCanceled
                                ? "bg-rose-500/15 text-rose-300"
                                : "bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {p.status}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">Votes: {p.votes}</span>
                      </div>
                      <div className="text-sm font-medium text-white">{p.memo}</div>
                      <div className="font-mono text-xs text-slate-400">
                        {formatAmount(p.amountUgnot, 6, 4)} GNOT → {p.recipient}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {p.streamId > 0 && (
                        <button
                          onClick={() => onOpenStream(p.streamId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                        >
                          Inspect Stream #{p.streamId} <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {!isExecuted && !isCanceled && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => runAction(() => onVoteProposal(p.id), `Vote on Proposal #${p.id}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                          >
                            <Vote className="h-3.5 w-3.5" /> Vote
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => runAction(() => onExecuteProposal(p.id), `Execute Proposal #${p.id}`)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <PlayCircle className="h-3.5 w-3.5" /> Execute
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Propose Cross-Realm Stream Form */}
        <form onSubmit={handlePropose} className="lg:col-span-2 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-violet-400" />
            <h3 className="text-base font-semibold text-white">Propose DAO Stream</h3>
          </div>
          <p className="text-xs text-slate-400">
            Submits a governance proposal on <code className="text-violet-300">flowdao</code> and auto-casts the proposer&apos;s vote.
          </p>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Contributor Recipient (g1...)</label>
            <input
              required
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Grant Amount (GNOT)</label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={amountGnot}
                onChange={(e) => setAmountGnot(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Duration (Days)</label>
              <input
                type="number"
                min="1"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cancelable}
                onChange={(e) => setCancelable(e.target.checked)}
                className="rounded border-slate-700 accent-violet-500"
              />
              Cancelable
            </label>
            {cancelable && (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Cancel Window (Days)</label>
                <input
                  type="number"
                  min="0"
                  value={cancelWindowDays}
                  onChange={(e) => setCancelWindowDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Proposal Memo</label>
            <input
              required
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-violet-500 py-2.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50"
          >
            {busy ? "Submitting..." : "Submit Governance Proposal"}
          </button>

          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-slate-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              {feedback}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

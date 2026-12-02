"use client";

import React, { useState } from "react";
import { Award, ShieldCheck, ExternalLink, ArrowDownToLine, Unlock, Layers, ArrowUpRight, Sparkles } from "lucide-react";
import { ONYX_CONFIG, ReceiptVaultStateDTO, StreamDTO, formatAmount, shortAddr } from "@/lib/flowrail";

interface ReceiptVaultPanelProps {
  vaultState: ReceiptVaultStateDTO | null;
  streams: StreamDTO[];
  isLiveMode: boolean;
  discountBps: number;
  onChangeDiscountBps: (bps: number) => void;
  onWrapStream: (streamId: number) => Promise<void>;
  onClaimToOwner: (streamId: number) => Promise<void>;
  onUnwrapStream: (streamId: number) => Promise<void>;
  onOpenStream: (streamId: number) => void;
}

export function ReceiptVaultPanel({
  vaultState,
  streams,
  isLiveMode,
  discountBps,
  onChangeDiscountBps,
  onWrapStream,
  onClaimToOwner,
  onUnwrapStream,
  onOpenStream,
}: ReceiptVaultPanelProps) {
  const [wrapId, setWrapId] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const gnowebReceiptUrl =
    isLiveMode && ONYX_CONFIG.flowreceiptPkgPath
      ? `${ONYX_CONFIG.gnowebUrl}/${ONYX_CONFIG.flowreceiptPkgPath.replace(/^gno\.land\//, "")}`
      : null;

  const eligibleStreams = streams.filter(
    (s) => s.status === 0 && s.transferable && s.recipient !== vaultState?.vaultAddr
  );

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

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-950/25 via-[#0B1120] to-[#0B1120] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-[11px] font-mono text-amber-300">
              <Award className="h-3.5 w-3.5" /> Canonical GRC721 ($FLOWREC) · On-Chain Integer NPV Pricing
            </div>
            <h2 className="text-lg font-semibold text-white">Flowrail Stream Receipt Vault & Cashflow Bond Oracle</h2>
            <p className="text-xs text-slate-400 max-w-2xl">
              Atomically wraps transferable Flowrail streams via <code className="text-emerald-300">ApproveOperator + Wrap</code> into{" "}
              <code className="text-amber-300">p/nt/grc721/v0</code> Receipt NFTs. Enforces 5 strict AAA collateral invariants (wrapped,
              active, irrevocable, non-pausable, zero unapproved milestones) and prices remaining cashflows on-chain with 128-bit integer{" "}
              <code className="text-sky-300">flowcurve.DiscountedNPV</code>.
            </p>
          </div>
          {gnowebReceiptUrl && (
            <a
              href={gnowebReceiptUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              Open FlowReceipt on gnoweb <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Wrapped NFT Supply</div>
            <div className="mt-1 font-mono text-xl font-bold text-amber-300">
              {vaultState?.totalSupply ?? 0} <span className="text-xs text-slate-400">$FLOWREC</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Vault Custody Address</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-200">
              {vaultState?.vaultAddr ? shortAddr(vaultState.vaultAddr) : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Anti-Trap Protection</div>
            <div className="mt-1 font-mono text-xs font-semibold text-emerald-300">
              DisableExternalCrank ACTIVE
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
              <span>NPV Discount Rate</span>
              <span className="font-mono text-sky-300">{(discountBps / 100).toFixed(1)}% APR</span>
            </div>
            <input
              type="range"
              min={200}
              max={2500}
              step={100}
              value={discountBps}
              onChange={(e) => onChangeDiscountBps(Number(e.target.value))}
              className="mt-2 w-full accent-sky-400"
            />
          </div>
        </div>
      </div>

      {/* Main Grid: Wrapped Receipts + Atomic 2-Msg Wrap */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Live Wrapped Stream Receipt NFTs</h3>
            <span className="font-mono text-xs text-slate-400">
              {vaultState?.receipts.length || 0} receipt(s)
            </span>
          </div>

          {!vaultState || vaultState.receipts.length === 0 ? (
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No wrapped stream receipts yet. Wrap a transferable stream to mint a canonical GRC721 $FLOWREC receipt NFT.
            </div>
          ) : (
            <div className="space-y-3">
              {vaultState.receipts.map((r) => (
                <div
                  key={r.streamId}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-300">FLOWREC #{r.tokenId}</span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          r.collateralGrade
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {r.collateralGrade ? "AAA IRREVOCABLE" : "NON-AAA (REVOCABLE / PAUSABLE)"}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">Owner: {shortAddr(r.owner)}</span>
                    </div>
                    <button
                      onClick={() => onOpenStream(r.streamId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500 hover:text-emerald-300"
                    >
                      Stream #{r.streamId} <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                    <div className="rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase">Remaining Locked</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {formatAmount(r.remainingLocked, r.decimals, 4)} {r.symbol}
                      </div>
                    </div>
                    <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-2.5">
                      <div className="text-[10px] text-sky-400 uppercase">
                        On-Chain NPV @ {(discountBps / 100).toFixed(0)}%
                      </div>
                      <div className="mt-0.5 font-semibold text-sky-300">
                        {r.collateralGrade
                          ? `${formatAmount(r.totalNpv, r.decimals, 4)} ${r.symbol} (-${(r.haircutBps / 100).toFixed(2)}%)`
                          : "N/A"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5">
                      <div className="text-[10px] text-emerald-400 uppercase">Claimable Now</div>
                      <div className="mt-0.5 font-semibold text-emerald-300">
                        {formatAmount(r.claimableNow, r.decimals, 4)} {r.symbol}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      disabled={busy || BigInt(r.claimableNow || "0") <= 0n}
                      onClick={() => runAction(() => onClaimToOwner(r.streamId), `ClaimToOwner #${r.streamId}`)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" /> Claim to NFT Owner
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => runAction(() => onUnwrapStream(r.streamId), `Unwrap FLOWREC #${r.streamId}`)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Unwrap & Burn NFT
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Atomic 2-Msg Wrap Form */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-400" />
            <h3 className="text-base font-semibold text-white">Atomic 1-Tx Stream Wrap</h3>
          </div>
          <p className="text-xs text-slate-400">
            Broadcasts a single 2-message bundle (<code className="text-emerald-300">ApproveOperator</code> +{" "}
            <code className="text-amber-300">Wrap</code>) so front-running is impossible. Caller must be the stream&apos;s current recipient.
          </p>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Stream ID to Wrap</label>
            <input
              type="number"
              min={1}
              placeholder={eligibleStreams[0] ? String(eligibleStreams[0].id) : "1"}
              value={wrapId}
              onChange={(e) => setWrapId(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          {eligibleStreams.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400">Quick-select transferable active stream:</div>
              <div className="flex flex-wrap gap-1.5">
                {eligibleStreams.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setWrapId(String(s.id))}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-amber-500 hover:text-amber-300"
                  >
                    #{s.id} ({s.symbol}{!s.cancelable && !s.pausable ? " · AAA" : ""})
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            disabled={busy || !wrapId || Number(wrapId) <= 0}
            onClick={() => runAction(() => onWrapStream(Number(wrapId)), `Wrap Stream #${wrapId} -> FLOWREC`)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4" />
            {busy ? "Wrapping..." : "ApproveOperator + Mint $FLOWREC NFT"}
          </button>

          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-slate-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              {feedback}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

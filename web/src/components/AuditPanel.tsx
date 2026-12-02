"use client";

import React, { useState } from "react";
import { ShieldCheck, Droplets, ExternalLink, Terminal, CalendarClock, Landmark } from "lucide-react";
import { ONYX_CONFIG, ProtocolStatsDTO, UnlockCalendarDTO, formatAmount } from "@/lib/flowrail";

interface AuditPanelProps {
  stats: ProtocolStatsDTO;
  calendars: UnlockCalendarDTO[];
  auditMarkdown: string;
  isLiveMode: boolean;
  onFaucetFusd: () => Promise<void>;
}

export function AuditPanel({ stats, calendars, auditMarkdown, isLiveMode, onFaucetFusd }: AuditPanelProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [selectedAssetIdx, setSelectedAssetIdx] = useState(0);

  const handleFaucet = async () => {
    setBusy(true);
    setNote(null);
    try {
      await onFaucetFusd();
      setNote("Minted 1,000 FUSD to your wallet!");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const gnowebAuditUrl =
    isLiveMode && ONYX_CONFIG.flowrailPkgPath
      ? `${ONYX_CONFIG.gnowebUrl}/${ONYX_CONFIG.flowrailPkgPath.replace(/^gno\.land\//, "")}:audit`
      : null;

  const gnowebDaoUrl =
    isLiveMode && ONYX_CONFIG.flowdaoPkgPath
      ? `${ONYX_CONFIG.gnowebUrl}/${ONYX_CONFIG.flowdaoPkgPath.replace(/^gno\.land\//, "")}`
      : null;

  const activeCal = calendars[selectedAssetIdx] || calendars[0] || null;

  const renderCalBar = (label: string, rawAmt: string, totalLocked: string, decimals: number, symbol: string) => {
    const val = BigInt(rawAmt || "0");
    const tot = BigInt(totalLocked || "1");
    const pct = tot > 0n ? Number((val * 10000n) / tot) / 100 : 0;
    return (
      <div key={label} className="space-y-1">
        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-slate-300">{label}</span>
          <span className="text-slate-100">
            {formatAmount(val, decimals, 2)} {symbol}{" "}
            <span className="text-slate-500">({pct.toFixed(1)}%)</span>
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all"
            style={{ width: `${Math.min(100, Math.max(pct > 0 ? 2 : 0, pct))}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                Live O(1) Conservation-of-Funds Proof
              </h2>
              <p className="text-xs text-slate-400">
                Constant-gas on-chain invariant: <code className="text-emerald-300">ActiveLocked == Deposited - Withdrawn - Refunded &lt;= LiveCustodyBalance</code>
              </p>
            </div>
            {gnowebAuditUrl && (
              <a
                href={gnowebAuditUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-emerald-500"
              >
                Open on gnoweb <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Asset</th>
                  <th className="py-2.5 pr-4">Deposited</th>
                  <th className="py-2.5 pr-4">Withdrawn</th>
                  <th className="py-2.5 pr-4">Locked</th>
                  <th className="py-2.5 pr-4">Live Custody</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {stats.assets.map((a) => (
                  <tr key={a.assetKey}>
                    <td className="py-3 pr-4 font-semibold text-white">{a.symbol}</td>
                    <td className="py-3 pr-4 text-slate-300">{formatAmount(a.totalDeposited, a.decimals, 2)}</td>
                    <td className="py-3 pr-4 text-slate-300">{formatAmount(a.totalWithdrawn, a.decimals, 2)}</td>
                    <td className="py-3 pr-4 text-sky-300">{formatAmount(a.activeLocked, a.decimals, 2)}</td>
                    <td className="py-3 pr-4 text-emerald-300">{formatAmount(a.liveBalance, a.decimals, 2)}</td>
                    <td className="py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          a.solvent
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                        }`}
                      >
                        {a.solvent ? "VERIFIED PASS" : "MISMATCH"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* FUSD Testnet Faucet + FlowDAO Cross-Realm Card */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-1 text-[11px] font-mono text-sky-300">
              <Droplets className="h-3.5 w-3.5" /> Multi-Asset GRC20
            </div>
            <h3 className="text-sm font-semibold text-white">FlowUSD (FUSD) Faucet</h3>
            <p className="text-xs text-slate-400">
              Mint 1,000 test FUSD registered in <code className="text-slate-300">r/nt/grc20reg/v0</code>.
            </p>
            <button
              disabled={busy}
              onClick={handleFaucet}
              className="w-full rounded-xl bg-sky-500 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {busy ? "Minting..." : "Mint 1,000 FUSD"}
            </button>
            {note && <div className="text-xs font-mono text-emerald-300">{note}</div>}
          </div>

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-5 space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-300">
              <Landmark className="h-3.5 w-3.5" /> Cross-Realm DAO Composability
            </div>
            <h3 className="text-sm font-semibold text-white">FlowDAO Treasury Realm</h3>
            <p className="text-xs text-slate-400">
              Live on-chain DAO realm that votes on proposals and opens native GNOT streams on Flowrail via{" "}
              <code className="text-emerald-300">banker.IsCanonical</code>.
            </p>
            {gnowebDaoUrl && (
              <a
                href={gnowebDaoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200"
              >
                Inspect FlowDAO Live on gnoweb <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Institutional Proof-of-Lock & Token Unlock Calendar */}
      {activeCal && (
        <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-sky-400" />
                Proof-of-Lock & Forward Token Unlock Calendar ({activeCal.symbol})
              </h2>
              <p className="text-xs text-slate-400">
                Real-time scheduled liquidity unlocks across {activeCal.activeStreams} active streams · Total Locked:{" "}
                <span className="font-mono text-emerald-300">
                  {formatAmount(activeCal.totalLocked, activeCal.decimals, 2)} {activeCal.symbol}
                </span>
              </p>
            </div>
            {calendars.length > 1 && (
              <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
                {calendars.map((c, idx) => (
                  <button
                    key={c.assetKey}
                    onClick={() => setSelectedAssetIdx(idx)}
                    className={`rounded-lg px-3 py-1 font-mono ${
                      idx === selectedAssetIdx ? "bg-emerald-500 text-slate-950 font-semibold" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {c.symbol}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {renderCalBar("Claimable Now", activeCal.claimableNow, activeCal.totalLocked, activeCal.decimals, activeCal.symbol)}
            {renderCalBar("Next 24 Hours", activeCal.next24h, activeCal.totalLocked, activeCal.decimals, activeCal.symbol)}
            {renderCalBar("Days 2 – 7", activeCal.next7d, activeCal.totalLocked, activeCal.decimals, activeCal.symbol)}
            {renderCalBar("Days 8 – 30", activeCal.next30d, activeCal.totalLocked, activeCal.decimals, activeCal.symbol)}
            {renderCalBar("Days 31 – 90", activeCal.next90d, activeCal.totalLocked, activeCal.decimals, activeCal.symbol)}
            {renderCalBar("Beyond 90d / Gated", activeCal.beyond90d, activeCal.totalLocked, activeCal.decimals, activeCal.symbol)}
          </div>
        </div>
      )}

      {/* Native gnoweb vm/qrender output */}
      <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="inline-flex items-center gap-2 text-xs font-mono text-slate-300">
            <Terminal className="h-4 w-4 text-emerald-400" />
            Raw On-Chain <code className="text-emerald-400">Render(&quot;audit&quot;)</code> Output (vm/qrender)
          </span>
          <span className="text-[11px] font-mono text-slate-500">{stats.realmPkgPath}</span>
        </div>
        <pre className="overflow-x-auto rounded-xl bg-slate-950 border border-slate-800/80 p-4 text-xs font-mono text-slate-300 leading-relaxed whitespace-pre-wrap">
          {auditMarkdown}
        </pre>
      </div>
    </div>
  );
}

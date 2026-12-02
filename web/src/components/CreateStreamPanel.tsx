"use client";

import React, { useMemo, useState } from "react";
import { Sparkles, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { CurveKind, ONYX_CONFIG, StreamDTO } from "@/lib/flowrail";
import { CurveChart } from "./CurveChart";

export interface CreateStreamPayload {
  curveKind: CurveKind;
  recipient: string;
  assetKey: string;
  symbol: string;
  decimals: number;
  amountRaw: string;
  durationSec: number;
  cliffPct: number;
  cliffLumpPct: number;
  power: 2 | 3 | 4;
  tranches: { offsetPct: number; amountPct: number; requireApproval: boolean }[];
  cancelable: boolean;
  pausable: boolean;
  transferable: boolean;
  memo: string;
}

interface CreateStreamPanelProps {
  nowSec: number;
  onSubmit: (payload: CreateStreamPayload) => Promise<void>;
}

const CURVE_OPTIONS: { kind: CurveKind; label: string; desc: string }[] = [
  { kind: 0, label: "Linear", desc: "Constant per-second flow from start to end" },
  { kind: 1, label: "Cliff + Linear", desc: "Zero until cliff, then catch-up or custom lump sum" },
  { kind: 2, label: "Milestone Tranche", desc: "Discrete tranches with optional on-chain approval gates" },
  { kind: 3, label: "Exponential", desc: "Back-loaded convex power curve (t^2, t^3, t^4)" },
];

export function CreateStreamPanel({ nowSec, onSubmit }: CreateStreamPanelProps) {
  const [curveKind, setCurveKind] = useState<CurveKind>(1);
  const [assetChoice, setAssetChoice] = useState<"ugnot" | "flowusd">("ugnot");
  const [recipient, setRecipient] = useState("g1d9h8vhmjv4347v2lta047h6lta047h6lv2jfvy");
  const [amountDisplay, setAmountDisplay] = useState("0.5");
  const [durationHours, setDurationHours] = useState(24);
  const [cliffPct, setCliffPct] = useState(25);
  const [cliffLumpPct, setCliffLumpPct] = useState(30);
  const [power, setPower] = useState<2 | 3 | 4>(3);
  const [tranches, setTranches] = useState([
    { offsetPct: 25, amountPct: 25, requireApproval: false },
    { offsetPct: 60, amountPct: 35, requireApproval: true },
    { offsetPct: 100, amountPct: 40, requireApproval: true },
  ]);
  const [cancelable, setCancelable] = useState(true);
  const [pausable, setPausable] = useState(true);
  const [transferable, setTransferable] = useState(true);
  const [memo, setMemo] = useState("Contributor Vesting Schedule");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const amountRaw = useMemo(() => {
    const parsed = Number(amountDisplay);
    if (!Number.isFinite(parsed) || parsed <= 0) return "0";
    return String(Math.round(parsed * 1_000_000));
  }, [amountDisplay]);

  const durationSec = Math.max(60, Math.round(durationHours * 3600));
  const symbol = assetChoice === "ugnot" ? "GNOT" : "FUSD";
  const assetKey =
    assetChoice === "ugnot"
      ? "ugnot"
      : ONYX_CONFIG.fusdTokenKey || "gno.land/r/flowrail/flowusd.FUSD";

  // Build synthetic StreamDTO for instant live SVG curve preview
  const previewStream: StreamDTO = useMemo(() => {
    const start = nowSec;
    const end = nowSec + durationSec;
    const dep = BigInt(amountRaw);
    const cliff = start + Math.max(1, Math.round((durationSec * cliffPct) / 100));
    const cliffAmt = cliffLumpPct > 0 ? ((dep * BigInt(cliffLumpPct)) / 100n).toString() : "0";

    const sumPct = tranches.reduce((s, t) => s + t.amountPct, 0) || 100;
    let allocated = 0n;
    const builtTranches = tranches.map((tr, i) => {
      const isLast = i === tranches.length - 1;
      const amt = isLast ? dep - allocated : (dep * BigInt(tr.amountPct)) / BigInt(sumPct);
      allocated += amt;
      return {
        index: i,
        unlockAt: start + Math.max(1, Math.round((durationSec * tr.offsetPct) / 100)),
        amount: amt.toString(),
        requireApproval: tr.requireApproval,
        // Show full planned milestone staircase in Curve Studio preview (amber markers still denote gated tranches)
        approved: true,
      };
    });

    return {
      id: 999,
      parentId: 0,
      sender: "you",
      recipient,
      assetKey,
      symbol,
      decimals: 6,
      curveKind,
      curveName: CURVE_OPTIONS[curveKind].label,
      deposit: amountRaw,
      withdrawn: "0",
      refunded: "0",
      splitOut: "0",
      remainingLocked: amountRaw,
      vestedNow: "0",
      withdrawableNow: "0",
      flowRatePerSec: "0",
      progressBps: 0,
      start,
      end,
      effectiveEnd: end,
      cliff,
      cliffAmount: cliffAmt,
      power,
      pausedAt: 0,
      totalPaused: 0,
      status: 0,
      statusName: "Preview",
      cancelable,
      pausable,
      transferable,
      createdAt: nowSec,
      canceledAt: 0,
      memo,
      tranches: builtTranches,
      chainNow: nowSec,
    };
  }, [
    nowSec,
    durationSec,
    amountRaw,
    cliffPct,
    cliffLumpPct,
    tranches,
    recipient,
    assetKey,
    symbol,
    curveKind,
    power,
    cancelable,
    pausable,
    transferable,
    memo,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const cleanRec = recipient.trim();
      if (!/^g1[a-z0-9]{38}$/.test(cleanRec)) {
        throw new Error("Invalid Gno address: must be a 40-character bech32 g1... address.");
      }
      if (BigInt(amountRaw) <= 0n) {
        throw new Error("Deposit amount must be greater than 0.");
      }
      if (curveKind === 2) {
        let prevTs = 0;
        for (let i = 0; i < tranches.length; i++) {
          if (i > 0 && tranches[i].offsetPct <= tranches[i - 1].offsetPct) {
            throw new Error("Milestone % time values must be strictly increasing.");
          }
          const ts = Math.max(1, Math.round((durationSec * tranches[i].offsetPct) / 100));
          if (ts <= prevTs) {
            throw new Error("Milestone timestamps collide at this duration — increase duration or % spacing.");
          }
          prevTs = ts;
        }
      }
      await onSubmit({
        curveKind,
        recipient: recipient.trim(),
        assetKey,
        symbol,
        decimals: 6,
        amountRaw,
        durationSec,
        cliffPct,
        cliffLumpPct,
        power,
        tranches,
        cancelable,
        pausable: curveKind === 2 ? false : pausable,
        transferable,
        memo: memo.trim(),
      });
      setStatusMsg("Stream deployed successfully!");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      {/* Left: Controls */}
      <div className="lg:col-span-3 space-y-5 rounded-2xl border border-slate-800 bg-[#0B1120] p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Visual Curve Studio</h2>
            <p className="text-xs text-slate-400">
              Design deterministic integer-only vesting curves powered by <code className="text-emerald-400">flowcurve</code>
            </p>
          </div>
          <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
            {(["ugnot", "flowusd"] as const).map((choice) => (
              <button
                type="button"
                key={choice}
                onClick={() => {
                  setAssetChoice(choice);
                  setAmountDisplay(choice === "ugnot" ? "0.5" : "100");
                }}
                className={`rounded-lg px-3 py-1.5 font-mono font-medium transition ${
                  assetChoice === choice
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {choice === "ugnot" ? "GNOT (Native)" : "FUSD (GRC20)"}
              </button>
            ))}
          </div>
        </div>

        {/* Curve Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {CURVE_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.kind}
              onClick={() => setCurveKind(opt.kind)}
              className={`rounded-xl border p-3 text-left transition ${
                curveKind === opt.kind
                  ? "border-emerald-500/60 bg-emerald-500/10 text-white"
                  : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
              }`}
            >
              <div className="text-xs font-semibold">{opt.label}</div>
              <div className="mt-1 text-[11px] leading-snug text-slate-400">{opt.desc}</div>
            </button>
          ))}
        </div>

        {/* Recipient + Deposit + Duration */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Recipient Address (`g1...`)</label>
            <input
              required
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Total Deposit ({symbol})</label>
            <input
              type="number"
              min="0.01"
              step="any"
              required
              value={amountDisplay}
              onChange={(e) => setAmountDisplay(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Duration (Hours)</label>
            <input
              type="number"
              min="0.1"
              step="any"
              required
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">On-Chain Memo</label>
            <input
              maxLength={140}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Curve-specific parameters */}
        {curveKind === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-amber-300">Cliff Position</span>
                <span className="font-mono text-white">{cliffPct}% of duration</span>
              </div>
              <input
                type="range"
                min={5}
                max={90}
                value={cliffPct}
                onChange={(e) => setCliffPct(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-amber-300">Cliff Lump Sum (0% = proportional)</span>
                <span className="font-mono text-white">{cliffLumpPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={80}
                step={5}
                value={cliffLumpPct}
                onChange={(e) => setCliffLumpPct(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </div>
          </div>
        )}

        {curveKind === 3 && (
          <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-4">
            <div className="text-xs text-sky-300 mb-2">Convex Retention Exponent</div>
            <div className="flex gap-2.5">
              {([2, 3, 4] as const).map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPower(p)}
                  className={`flex-1 rounded-lg border py-2 font-mono text-xs font-semibold ${
                    power === p
                      ? "border-sky-400 bg-sky-500/20 text-white"
                      : "border-slate-800 bg-slate-950 text-slate-400"
                  }`}
                >
                  t^{p} ({p === 2 ? "Quadratic" : p === 3 ? "Cubic" : "Quartic"})
                </button>
              ))}
            </div>
          </div>
        )}

        {curveKind === 2 && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Milestone Tranches</span>
              <button
                type="button"
                onClick={() =>
                  setTranches((prev) => [
                    ...prev,
                    { offsetPct: 100, amountPct: 20, requireApproval: true },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-200 hover:border-emerald-500"
              >
                <Plus className="h-3.5 w-3.5" /> Add Milestone
              </button>
            </div>
            {tranches.map((tr, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center text-xs">
                <div className="col-span-3">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={tr.offsetPct}
                    onChange={(e) =>
                      setTranches((prev) =>
                        prev.map((x, idx) => (idx === i ? { ...x, offsetPct: Number(e.target.value) } : x))
                      )
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 font-mono text-white"
                  />
                  <span className="text-[10px] text-slate-500">% time</span>
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={tr.amountPct}
                    onChange={(e) =>
                      setTranches((prev) =>
                        prev.map((x, idx) => (idx === i ? { ...x, amountPct: Number(e.target.value) } : x))
                      )
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 font-mono text-white"
                  />
                  <span className="text-[10px] text-slate-500">weight</span>
                </div>
                <label className="col-span-5 flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tr.requireApproval}
                    onChange={(e) =>
                      setTranches((prev) =>
                        prev.map((x, idx) => (idx === i ? { ...x, requireApproval: e.target.checked } : x))
                      )
                    }
                    className="accent-amber-400"
                  />
                  Sender Sign-Off Gate
                </label>
                <div className="col-span-1 text-right">
                  {tranches.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setTranches((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Policy toggles */}
        <div className="flex flex-wrap gap-5 pt-1 text-xs text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={cancelable} onChange={(e) => setCancelable(e.target.checked)} className="accent-emerald-500" />
            Cancelable by Sender
          </label>
          {curveKind !== 2 && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={pausable} onChange={(e) => setPausable(e.target.checked)} className="accent-emerald-500" />
              Pausable by Sender
            </label>
          )}
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={transferable} onChange={(e) => setTransferable(e.target.checked)} className="accent-emerald-500" />
            {curveKind === 0 || curveKind === 1 ? "Transferable & Splittable" : "Transferable (GRC721 Wrap Eligible)"}
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {busy ? "Broadcasting..." : `Launch ${symbol} Stream`}
          </button>
          {statusMsg && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {statusMsg}
            </span>
          )}
        </div>
      </div>

      {/* Right: Live Curve Preview */}
      <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 flex flex-col justify-between space-y-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Real-Time Curve Preview
          </div>
          <h3 className="mt-1 text-base font-semibold text-white">
            {CURVE_OPTIONS[curveKind].label} · {amountDisplay || "0"} {symbol}
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Exact integer parity with <code className="text-slate-300">flowcurve.VestedAt</code> (128-bit overflow-safe MulDiv).
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-4">
          <CurveChart stream={previewStream} nowSec={nowSec + Math.round(durationSec * 0.35)} height={210} />
          <div className="mt-2 text-[11px] text-center text-slate-500 font-mono">
            Blue marker illustrates t = 35% elapsed
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 space-y-2 text-xs font-mono">
          <div className="flex justify-between">
            <span className="text-slate-400">Avg Flow Rate</span>
            <span className="text-emerald-300">
              {((Number(amountDisplay) || 0) / Math.max(0.1, durationHours)).toFixed(4)} {symbol}/hr
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Custody Guard</span>
            <span className="text-slate-200">CEI + Reentrancy Lock</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Asset Custody</span>
            <span className="text-slate-200">{assetChoice === "ugnot" ? "Native Banker" : "GRC20 RealmTeller"}</span>
          </div>
        </div>
      </div>
    </form>
  );
}

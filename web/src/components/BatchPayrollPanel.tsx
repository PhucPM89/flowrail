"use client";

import React, { useMemo, useState } from "react";
import { Users, Send, CheckCircle2, FileSpreadsheet } from "lucide-react";
import { ONYX_CONFIG, formatAmount } from "@/lib/flowrail";

const SAMPLE_CSV = `g1d9h8vhmjv4347v2lta047h6lta047h6lv2jfvy,0.45
g1d9h8vhmjv4347vjlta047h6lta047h6l0wewdp,0.30
g1d9h8vhmjv4347v6lta047h6lta047h6lw4854z,0.25`;

export interface BatchPayrollPayload {
  recipients: string[];
  amountsRaw: string[];
  assetKey: string;
  symbol: string;
  durationSec: number;
  memo: string;
}

interface BatchPayrollPanelProps {
  onSubmit: (payload: BatchPayrollPayload) => Promise<void>;
}

export function BatchPayrollPanel({ onSubmit }: BatchPayrollPanelProps) {
  const [csv, setCsv] = useState(SAMPLE_CSV);
  const [assetChoice, setAssetChoice] = useState<"ugnot" | "flowusd">("ugnot");
  const [durationDays, setDurationDays] = useState(30);
  const [memo, setMemo] = useState("DAO December Contributor Payroll");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const parsed = useMemo(() => {
    const rows: { recipient: string; amountRaw: bigint; valid: boolean }[] = [];
    for (const line of csv.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const [addr, amtStr] = trimmed.split(",").map((s) => s.trim());
      const num = Number(amtStr);
      const valid = Boolean(addr && /^g1[a-z0-9]{38}$/.test(addr) && Number.isFinite(num) && num > 0);
      rows.push({
        recipient: addr || "",
        amountRaw: valid ? BigInt(Math.round(num * 1_000_000)) : 0n,
        valid,
      });
    }
    const total = rows.reduce((acc, r) => acc + r.amountRaw, 0n);
    const exceedsMax = rows.length > 50;
    return { rows, total, exceedsMax, allValid: rows.length > 0 && !exceedsMax && rows.every((r) => r.valid) };
  }, [csv]);

  const symbol = assetChoice === "ugnot" ? "GNOT" : "FUSD";
  const assetKey =
    assetChoice === "ugnot"
      ? "ugnot"
      : ONYX_CONFIG.fusdTokenKey || "gno.land/r/flowrail/flowusd.FUSD";

  const handleDeploy = async () => {
    if (!parsed.allValid) return;
    setBusy(true);
    setMsg(null);
    try {
      await onSubmit({
        recipients: parsed.rows.map((r) => r.recipient),
        amountsRaw: parsed.rows.map((r) => r.amountRaw.toString()),
        assetKey,
        symbol,
        durationSec: Math.max(3600, Math.round(durationDays * 86400)),
        memo: memo.trim(),
      });
      setMsg(`Atomic batch deployed: ${parsed.rows.length} streams created in 1 transaction!`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <div className="lg:col-span-3 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-400" />
              Atomic DAO Batch Payroll
            </h2>
            <p className="text-xs text-slate-400">
              Launch up to 50 streams in a single <code className="text-emerald-400">BatchCreateLinear</code> transaction.
            </p>
          </div>
          <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
            {(["ugnot", "flowusd"] as const).map((choice) => (
              <button
                type="button"
                key={choice}
                onClick={() => setAssetChoice(choice)}
                className={`rounded-lg px-3 py-1.5 font-mono font-medium ${
                  assetChoice === choice ? "bg-emerald-500 text-slate-950" : "text-slate-400 hover:text-white"
                }`}
              >
                {choice === "ugnot" ? "GNOT" : "FUSD"}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs text-slate-400">CSV Rows (`g1_address, amount_in_{symbol}`)</label>
            <button
              type="button"
              onClick={() => setCsv(SAMPLE_CSV)}
              className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Load Sample Payroll
            </button>
          </div>
          <textarea
            rows={6}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Streaming Duration (Days)</label>
            <input
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Batch Memo</label>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            disabled={busy || !parsed.allValid}
            onClick={handleDeploy}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            {busy
              ? "Deploying Batch..."
              : parsed.exceedsMax
                ? `Too Many Rows (${parsed.rows.length} / 50 Max)`
                : `Deploy ${parsed.rows.length} Streams (${formatAmount(parsed.total, 6, 2)} ${symbol})`}
          </button>
          {msg && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> {msg}
            </span>
          )}
        </div>
      </div>

      {/* Preview table */}
      <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Validated Recipients</h3>
          <span className="font-mono text-xs text-emerald-400">
            Total: {formatAmount(parsed.total, 6, 2)} {symbol}
          </span>
        </div>
        <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
          {parsed.rows.map((row, idx) => (
            <div key={idx} className="flex items-center justify-between py-2.5 text-xs font-mono">
              <span className={row.valid ? "text-slate-300 truncate max-w-[60%]" : "text-rose-400"}>
                {row.recipient || "(missing address)"}
              </span>
              <span className={row.valid ? "text-emerald-300" : "text-rose-400"}>
                {row.valid ? `${formatAmount(row.amountRaw, 6, 2)} ${symbol}` : "INVALID"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

"use client";

import React from "react";
import { StreamDTO, vestedAtBigInt } from "@/lib/flowrail";

interface CurveChartProps {
  stream: StreamDTO;
  nowSec: number;
  height?: number;
  compact?: boolean;
}

export function CurveChart({ stream, nowSec, height = 180, compact = false }: CurveChartProps) {
  const width = 560;
  const padL = compact ? 10 : 44;
  const padR = compact ? 10 : 18;
  const padT = 16;
  const padB = compact ? 14 : 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const deposit = BigInt(stream.deposit || "1");
  const start = stream.start;
  const end = Math.max(stream.end, start + 1);
  const dur = end - start;

  // Evaluate clean unpaused schedule points to draw full curve silhouette
  const previewStream: StreamDTO = {
    ...stream,
    status: 0,
    pausedAt: 0,
    totalPaused: 0,
  };

  const samples = 64;
  const points: { x: number; y: number; t: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const frac = i / samples;
    const t = Math.round(start + dur * frac);
    const v = vestedAtBigInt(previewStream, t);
    const ratio = deposit > 0n ? Number((v * 10000n) / deposit) / 10000 : 0;
    const x = padL + frac * innerW;
    const y = padT + innerH * (1 - ratio);
    points.push({ x, y, t });
  }

  const linePath = points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const effNow = (stream.pausedAt > 0 && nowSec > stream.pausedAt ? stream.pausedAt : nowSec) - stream.totalPaused;
  const clampedNow = Math.max(start, Math.min(end, effNow));
  const nowFrac = (clampedNow - start) / dur;
  const nowX = padL + nowFrac * innerW;
  const curVested = vestedAtBigInt(stream, nowSec);
  const curRatio = deposit > 0n ? Number((curVested * 10000n) / deposit) / 10000 : 0;
  const nowY = padT + innerH * (1 - curRatio);

  // Build vested shaded polygon up to nowX
  const vestedPts = points.filter((p) => p.x <= nowX);
  vestedPts.push({ x: nowX, y: nowY, t: clampedNow });
  const areaPath =
    vestedPts.length > 1
      ? `M ${padL} ${padT + innerH} ` +
        vestedPts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") +
        ` L ${nowX.toFixed(1)} ${padT + innerH} Z`
      : "";

  const cliffX =
    stream.curveKind === 1 && stream.cliff > start && stream.cliff <= end
      ? padL + ((stream.cliff - start) / dur) * innerW
      : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto select-none overflow-visible"
      role="img"
      aria-label={`Vesting curve for ${stream.curveName}`}
    >
      <defs>
        <linearGradient id={`grad-${stream.id}-${compact ? "c" : "f"}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {/* Grid lines */}
      {[0, 0.5, 1].map((g) => {
        const y = padT + innerH * (1 - g);
        return (
          <g key={g}>
            <line
              x1={padL}
              y1={y}
              x2={padL + innerW}
              y2={y}
              stroke="rgba(148,163,184,0.12)"
              strokeDasharray="3 4"
            />
            {!compact && (
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {Math.round(g * 100)}%
              </text>
            )}
          </g>
        );
      })}

      {/* Vested area fill */}
      {areaPath && <path d={areaPath} fill={`url(#grad-${stream.id}-${compact ? "c" : "f"})`} />}

      {/* Full curve outline */}
      <path d={linePath} fill="none" stroke="#34d399" strokeWidth={compact ? 1.75 : 2.25} strokeLinecap="round" />

      {/* Cliff marker */}
      {cliffX !== null && (
        <g>
          <line
            x1={cliffX}
            y1={padT}
            x2={cliffX}
            y2={padT + innerH}
            stroke="#f59e0b"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          {!compact && (
            <text x={cliffX + 4} y={padT + 10} className="fill-amber-400 text-[10px] font-mono">
              CLIFF
            </text>
          )}
        </g>
      )}

      {/* Tranche markers */}
      {stream.curveKind === 2 &&
        stream.tranches.map((tr) => {
          const tx = padL + Math.max(0, Math.min(1, (tr.unlockAt - start) / dur)) * innerW;
          const color = tr.requireApproval && !tr.approved ? "#f59e0b" : "#10b981";
          return (
            <g key={tr.index}>
              <line x1={tx} y1={padT} x2={tx} y2={padT + innerH} stroke={color} strokeOpacity="0.35" strokeDasharray="2 3" />
              <circle cx={tx} cy={padT + innerH} r={3.5} fill={color} />
            </g>
          );
        })}

      {/* Current time cursor */}
      <line x1={nowX} y1={padT} x2={nowX} y2={padT + innerH} stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="3 3" />
      <circle cx={nowX} cy={nowY} r={compact ? 3.5 : 5} fill="#070B14" stroke="#38bdf8" strokeWidth="2.2" />

      {!compact && (
        <>
          <text x={padL} y={height - 6} className="fill-slate-500 text-[10px] font-mono">
            START
          </text>
          <text x={padL + innerW} y={height - 6} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
            END
          </text>
        </>
      )}
    </svg>
  );
}

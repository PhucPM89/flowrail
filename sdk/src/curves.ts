import type { StreamDTO } from "./types.js";

const FP_SCALE = 1_000_000_000n;

/**
 * Exact BigInt mirror of `flowcurve.VestedAt` in Gno so the Web UI can tick
 * claimable balances smoothly at 60fps between Onyx block updates with zero
 * drift against on-chain settlement.
 */
export function vestedAtBigInt(stream: StreamDTO, nowSec: number): bigint {
  if (stream.status === 2) {
    return BigInt(stream.canceledVested ?? stream.withdrawn);
  }
  if (stream.status === 4) {
    return BigInt(stream.withdrawn);
  }
  const deposit = BigInt(stream.deposit);
  if (stream.status === 3) {
    return deposit;
  }
  if (deposit <= 0n || stream.end <= stream.start) {
    return 0n;
  }

  let t = nowSec;
  if (stream.pausedAt > 0 && t > stream.pausedAt) {
    t = stream.pausedAt;
  }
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
      const cliffAmt = BigInt(stream.cliffAmount);
      if (cliffAmt === 0n) {
        return (deposit * (eff - start)) / (end - start);
      }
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
      for (let i = 1; i < pow; i++) {
        powered = (powered * ratio) / FP_SCALE;
      }
      return (deposit * powered) / FP_SCALE;
    }
    default:
      return 0n;
  }
}

export function withdrawableAtBigInt(stream: StreamDTO, nowSec: number): bigint {
  if (stream.status === 3 || stream.status === 4) {
    return 0n;
  }
  const vested = vestedAtBigInt(stream, nowSec);
  const withdrawn = BigInt(stream.withdrawn);
  if (vested <= withdrawn) return 0n;
  const avail = vested - withdrawn;
  const rem = BigInt(stream.remainingLocked);
  return avail > rem ? rem : avail;
}

export function formatTokenAmount(raw: string | bigint, decimals: number, maxFrac = 4): string {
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

<div align="center">

# Flowrail

**Programmable Token Streaming, Milestone-Gated Vesting, Cross-Realm DAO Treasury Streaming & Proof-of-Lock Unlock Calendars**

[![Testnet](https://img.shields.io/badge/Testnet-onyx--1%20%7C%20v1.8.0-10b981?style=for-the-badge)](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2)
[![CI](https://img.shields.io/github/actions/workflow/status/PhucPM89/flowrail/ci.yml?branch=main&style=for-the-badge&label=CI%20%26%20Live%20Audit)](https://github.com/PhucPM89/flowrail/actions/workflows/ci.yml)
[![VM Tests](https://img.shields.io/badge/GnoVM%20%2B%20SDK-39%2F39%20PASS-0ea5e9?style=for-the-badge)](#verification--real-internet-e2e-audit)
[![Live Solvency](https://img.shields.io/badge/O(1)%20Solvency-VERIFIED%20PASS-10b981?style=for-the-badge)](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:audit)
[![Cross-Realm DAO](https://img.shields.io/badge/FlowDAO-LIVE%20ON--CHAIN-8b5cf6?style=for-the-badge)](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowdao)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=for-the-badge)](#license)

[**Live Web dApp (Vercel)**](https://flowrail-xi.vercel.app) · [**Flowrail V2 On-Chain**](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2) · [**Live FlowDAO Realm**](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowdao) · [**Proof-of-Lock Calendar**](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:lock/ugnot) · [**Live Solvency Audit**](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:audit) · [**Pure Math Package**](https://onyx.testnets.gno.land/p/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowcurve) · [**Security Model**](SECURITY.md)

*Flowrail is an independent, community-built open-source protocol deployed on the `onyx-1` testnet and is not affiliated with or officially endorsed by Gno.land.*

</div>

---

## Overview

**Flowrail** is a composable financial primitive built natively around Gno `v1.8.0`'s capability security model (`cur realm`, `banker.IsCanonical`, `grc20reg`, `RealmTeller`, and `p/nt/grc721/v0`). It is architected as **five modular on-chain components**:

1. **`p/.../flowcurve`** — Reusable, deterministic, 128-bit integer curve mathematics (`Linear`, `Cliff+Linear`, `Milestone Tranche`, `Convex Exponential t²/t³/t⁴`, pause/resume effective time, `MulDivCeil`, **on-chain integer NPV cashflow bond pricing `DiscountedNPV`**, and deterministic ASCII chart rendering) with zero floating-point operations.
2. **`r/.../flowrail`** — `O(1)`-scaling multi-asset streaming custody protocol (`ugnot` + any canonical `grc20reg` GRC20) featuring **Cross-Realm Canonical Banker Deposits** (`CreateLinearFromRealm` / `CreateCliffFromRealm` / `CreateLinearGRC20FromRealm`), **Typed Go `StreamReceiver` Composable Hooks** (`RegisterReceiverHook` for zero-ABI Auto-DCA, Self-Repaying Loans, and DAO Revenue Routing with reentrancy protection), **Pull-Safe `Cancel`**, monotonic **`CancelDeadline`**, permissionless **`WithdrawFor` cranking**, immutable **M-of-N Milestone Approval Committees** (`SetMilestoneCommittee`), composable **`SplitStream`** (`MaxSplitDepth=3`), atomic **`BatchCreateLinear`** DAO payroll, **`O(days)` Slope-Delta Epoch Unlock Index** (`GetDailyUnlockScheduleJSON`), and cursor-paginated **Proof-of-Lock Unlock Calendars** (`GetUnlockCalendarPageJSON` & `:lock/{asset}`).
3. **`r/.../flowdao`** — Live **multi-asset on-chain DAO Governance & Treasury realm** (`ugnot` + GRC20 stablecoins) with quorum-gated member/quorum/cancel governance (`countActiveVotes`), typed `StreamReceiver` revenue hooks (`EnableRevenueHook`), and `GetDAOStateJSON()`, executing streams via transient `banker.NewBanker(banker.BankerTypeRealmSend, cur)` or `grc20.RealmTeller.Approve`.
4. **`r/.../flowreceipt`** — Canonical **`p/nt/grc721/v0` Stream Receipt NFT Vault (`$FLOWREC`)** that wraps transferable Flowrail streams atomically via `ApproveOperator` + `Wrap` (`TransferStreamFrom`), enforces 5 strict invariants for `AAA IRREVOCABLE` DeFi collateral grading (`IsCollateralGrade`), prices wrapped cashflows on-chain via **`EstimateCollateralNPV(streamID, discountBps)`**, routes yield via permissionless `ClaimToOwner`, and supports zero-zombie `UnwrapStream`.
5. **`r/.../flowusd`** — A `grc20reg`-registered testnet stablecoin (`FUSD`, 6 decimals) with an open faucet so users can test multi-asset GRC20 streams immediately.

---

## Live Onyx Testnet Deployment (`onyx-1`)

All four packages are deployed, enabled, and live on `onyx-1`:

| Layer | Live `gnoweb` Path | Status / On-Chain Verification |
| :--- | :--- | :--- |
| **Pure Curve Math** | [`p/g194...gu58/flowcurve`](https://onyx.testnets.gno.land/p/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowcurve) | Live (`Block 1559059`, `16.53M gas`) |
| **FlowUSD GRC20** | [`r/g194...gu58/flowusd`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowusd) | Live on `onyx-1` (registered in `r/nt/grc20reg/v0`) |
| **Flowrail Core V2** | [`r/g194...gu58/flowrail/v2`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2) | Live (`Block 1559988`, enabled `1559999`, Custody: `g1ergyvva03qddu086cwm8qme702ehhf6duxkf86`) |
| **FlowDAO Consumer** | [`r/g194...gu58/flowdao`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowdao) | **Live on `onyx-1`** (`Block 1559832`, cross-realm `banker.IsCanonical` DAO treasury) |
| **Stream Receipt Vault** | `contracts/r/flowrail/flowreceipt` | **GnoVM `v1.8.0` Verified** (`p/nt/grc721/v0` atomic `ApproveOperator` + `Wrap`; ready for `v3` testnet rollout) |
| **Proof-of-Lock Calendar** | [`r/g194...gu58/flowrail/v2:lock/ugnot`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:lock/ugnot) | Live 24h / 7d / 30d / 90d / >90d unlock horizon buckets |
| **Live Solvency Audit** | [`r/g194...gu58/flowrail/v2:audit`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:audit) | **`PASS`** (`O(1)` solvency verified for `GNOT` & `FUSD`, `surplus=0`) |

### Live Seeded On-Chain Transactions (`onyx-1`)

| Stream | Curve & V2 Feature Demonstrated Live | Asset | Block | TX Hash | Live Link |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **#1** | **Cross-Realm FlowDAO Proposal Execution** (`banker.IsCanonical`, `1.0 GNOT`, 3d `CancelDeadline`) | `GNOT` | `1560033` | `h+l+QHdNFwuma1rOtjse8YxU/s0LswzVibNRmm6i90A=` | [View `:stream/1`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:stream/1) |
| **#2** | **Irrevocable Cubic (`t^3`) Retention Curve** (`1.5 GNOT`, live ticking) | `GNOT` | `1560034` | `ckPZELRxD9vRpyxi+nDZv48MZVuPbyCGCQ0YGzYWKrY=` | [View `:stream/2`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:stream/2) |
| **#3** | **30% Cliff + Linear (`3,000 FUSD`)** + **`SetCancelDeadline`** (`1560059`) + **Permissionless `WithdrawFor`** (`1560060`) | `FUSD` | `1560058` | `CB8bmsXiTdh926hsubn3Z7IIt7Ha3KL+0Ks4tkyjXrQ=` | [View `:stream/3`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:stream/3) |
| **#4** | **Milestone-Gated Builder Retention Tranches** (`4,000 FUSD`, 3 tranches with approval gates) | `FUSD` | `1560072` | `a/U5RlFxVGyeCJEEx17aO7me1lr7BWWyDfUOkFls9OM=` | [View `:stream/4`](https://onyx.testnets.gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v2:stream/4) |

---

## System Architecture

```mermaid
flowchart LR
    subgraph OffChain["Off-Chain Client Layer"]
        Web["Next.js 15 Web dApp\n(Curve Studio · Batch CSV · Unlock Calendar)"]
        SDK["@flowrail/sdk\n(Zero-Dep ABCI RPC · BigInt Curves · Adena)"]
        Adena["Adena Wallet\n(/vm.m_call + max_deposit)"]
    end

    subgraph OnChain["Gno.land onyx-1 Composable Multi-Realm Protocol"]
        DAO["r/.../flowdao\n(DAO Governance & Treasury Realm\nTransient BankerTypeRealmSend)"]
        Pure["p/.../flowcurve\n(Pure Package: 128-bit MulDiv\nLinear · Cliff · Tranche · Exp · ASCII)"]
        Core["r/.../flowrail/v2\n(O(1) Multi-Asset Custody · Pull-Safe Cancel\nCancelDeadline · WithdrawFor · SplitStream\nUnlock Calendar · Render + txlink)"]
        FUSD["r/.../flowusd\n(GRC20 Testnet Faucet)"]
        Reg["r/nt/grc20reg/v0\n(Canonical GRC20 Registry)"]
        Bank["chain/banker\n(banker.IsCanonical + RealmSend)"]
    end

    Web --> SDK
    Web --> Adena
    SDK -- "HTTPS JSON-RPC\n(vm/qeval · vm/qrender)" --> Core
    Adena -- "Signed MsgCall" --> Core
    Adena -- "Propose / Execute" --> DAO
    Adena -- "Faucet / Approve" --> FUSD
    DAO -- "CreateLinearFromRealm\n(canonical Banker)" --> Core
    DAO -- "validates schedule" --> Pure
    Core -- "imports" --> Pure
    Core -- "RealmTeller" --> Reg
    FUSD -- "registers" --> Reg
    Core -- "BankerTypeRealmSend" --> Bank
```

---

## Key Capabilities & Differentiation

| Capability | Typical Streaming Demo | **Flowrail V2 + FlowDAO** |
| :--- | :---: | :--- |
| Cross-Realm DAO Streaming | EOA `OriginSend` only | **`CreateLinearFromRealm` / `CreateCliffFromRealm` via `banker.IsCanonical` + live `flowdao` realm** |
| Composable Pure Math Package | Monolithic realm | **Reusable `p/.../flowcurve` (128-bit `MulDiv`, zero floats, ASCII charts)** |
| Supported Vesting Curves | Linear / Cliff only | **Linear, Cliff+Linear (proportional & custom), Milestone Tranches, Convex `t²/t³/t⁴`** |
| Multi-Asset Support | `ugnot` only | **Native `ugnot` + any canonical `grc20reg` GRC20 (bundled `FUSD`)** |
| Cancel Safety & Predictability | Push-transfer cancel (DoS risk) | **Pull-Safe `Cancel` (vested frozen for recipient pull) + monotonic `CancelDeadline`** |
| Automated Distribution | Recipient manual claim only | **Permissionless `WithdrawFor` cranker (anyone can settle directly to recipient)** |
| Institutional Token Transparency | None | **On-chain Proof-of-Lock & Forward Unlock Calendar (`24h / 7d / 30d / 90d / >90d` at `:lock/{asset}`)** |
| Scaling & Solvency Proof | `O(N)` full-table scans | **`O(1)` incremental status counters, `O(1)` `VerifyAccounting`, paginated `AuditStreamSum`, verified at 200+ streams** |
| Composable Stream Splitting | None | **`SplitStream` (bounded `MaxSplitDepth=3`, zero extra deposit, full lineage)** |
| Native `gnoweb` UX + SDK + dApp | Basic text or no client | **Unicode progress bars, ASCII curves, 1-click `txlink` actions + `@flowrail/sdk` + Next.js 15 Curve Studio** |

---

## Verification & Real-Internet E2E Audit

Flowrail V2 has been verified both locally on **GnoVM `v1.8.0`** and directly against the live **`onyx-1`** network over HTTPS:

### 1. Local GnoVM Unit, Scaling, Cross-Realm, Hook, NPV, Fuzzing & GRC721 Suite (`28/28 PASS`)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-gno.ps1
```
- `p/flowrail/flowcurve`: **9/9 PASS** (128-bit overflow safety, `MulDivCeil`, all 4 curves, monotonicity, pause/resume continuity, **integer `DiscountedNPV` across Linear/Cubic/Tranche**, ASCII renderer)
- `r/flowrail/flowusd`: **1/1 PASS** (GRC20 faucet, `grc20reg` registration, transfer)
- `r/flowrail/flowrail`: **13/13 PASS**, including:
  - `TestAuditAdversarialEdgeCases`: pre-cliff proportional split preservation, `MaxSplitDepth=3` enforcement, rejection of accidental native coins on GRC20 calls, zero-jump `MulDivCeil` `TopUp`, exponential split guard, `MaxBackdateSec=365d` anti-pollution bound, paginated `ListUserStreamsPageJSON`
  - `TestEOACannotRegisterReceiverHook`: enforces code-realm-only `RegisterReceiverHook`
  - `TestCancelDeadlineWithdrawForAndUnlockCalendar`: monotonic `SetCancelDeadline`, Pull-Safe `Cancel` + post-cancel pull withdrawal, permissionless `WithdrawFor`, exact `GetUnlockCalendar` conservation
  - `TestSlopeDeltaDailyEmissionAndPaginatedCalendar`: true `O(days)` Slope-Delta daily Linear emissions + left-consumed post-withdrawal projection + out-of-order Tranche withdrawal attribution + exact cursor-paginated `GetUnlockCalendarPage`
  - `TestImmutableMOfNMilestoneCommitteeAndOperatorTransfer`: immutable `2-of-3` milestone approval committee blocking sender rug-pull overwrites, outsiders & duplicate votes + single-use `ApproveOperator` / `TransferStreamFrom`
  - `TestStatefulRandomizedInvariantFuzz`: **120-step deterministic randomized stateful fuzzer** across all lifecycle transitions asserting `O(1)` solvency, exact stream-sum conservation, zero-jump `TopUp`, status counters, and Slope-Delta daily emission conservation after every step
  - `TestO1ScalingAt200Streams`: proves `O(1)` `GetStatsJSON`, `O(1)` `VerifyAccounting`, and paginated `AuditStreamSum` conservation across 200 live streams
  - `TestConservationOfFundsInvariant`: prime-amount multi-actor stress test across all curves, nested 2-level splits, batch excess refund, pause/resume, top-up, pull-safe cancel, and full drain down to strictly `0` locked dust
- `r/flowrail/flowdao`: **4/4 PASS** (`TestCrossRealmDAOStreamingLifecycle`, `TestCrossRealmGRC20DAOStreaming`, `TestSingleMemberCannotHijackQuorum`, and **`TestCrossRealmTypedGoStreamReceiverHook`** — proving real cross-realm `StreamReceiver` hook execution on `WithdrawFor` with reentrancy lock enforcement, quorum-gated `CancelProposal` & `ConfigProposal`, and ex-member phantom vote invalidation)
- `r/flowrail/flowreceipt`: **1/1 PASS** (`TestGRC721StreamReceiptLifecycle` — atomic 2-msg `ApproveOperator` + `Wrap`, `DisableExternalCrank` blocking `WithdrawFor` fund trapping, 5-invariant `AAA IRREVOCABLE` collateral grading, **on-chain `EstimateCollateralNPV` bond valuation**, permissionless `ClaimToOwner`, and zero-zombie `UnwrapStream`).

### 2. `@flowrail/sdk` Unit & Property Suite (`11/11 PASS`)
```bash
cd sdk && npm test
```
Verifies 128-bit BigInt overflow safety, fractional 60fps timestamp flooring, 250 randomized monotonic linear schedules, Cliff+Linear (proportional & custom lump-sum), Exponential (`t²/t³/t⁴`), Milestone Tranche approval gates, Pause/Resume freeze continuity, Pull-Safe Cancel, dynamic gas/storage-deposit estimation, M-of-N committee, multi-asset GRC20 DAO, and atomic **2-msg** GRC721 receipt wrap bundles (`ApproveOperator` + `Wrap`).

### 3. Live Internet Audit Against `onyx-1` (`0 Discrepancies`)
Run this script at any time to audit live `flowrail/v2` and `flowdao` over HTTPS directly from `rpc.onyx.testnets.gno.land`:
```bash
cd sdk && npm install && npm run build
node scripts/audit-live-onyx.mjs
```
Verified live on `onyx-1`:
- **Solvency (`O(1)`):** `FUSD` (`6,093.70 locked == 6,093.70 live`, `906.30 withdrawn via WithdrawFor`) & `GNOT` (`2.50 locked == 2.50 live`) → **`PASS` (`surplus=0`)**
- **Unlock Calendar Conservation:** `claimableNow + 24h + 7d + 30d + 90d + >90d === totalLocked === activeLocked` (`EXACT` for both `GNOT` and `FUSD`)
- **Cross-Realm Ownership:** Stream #1 confirmed live with `sender = flowdao realm address` + `cancelDeadline` set via cross-realm call
- **Bitwise SDK Parity:** `4/4` live V2 streams matched `vestedAtBigInt === vestedNow` and `withdrawableAtBigInt === withdrawableNow` to the exact single micro-unit
- **Live `gnoweb` Routes:** All 11 public routes (`flowcurve`, `flowusd`, `flowrail/v2`, `:audit`, `:lock/ugnot`, `:json`, `:stream/1..4`, `flowdao`) return `HTTP 200`.

See [SECURITY.md](SECURITY.md) for the complete threat model and Gno `v1.8.0` capability-security breakdown.

---

## Repository Structure

```text
├── contracts/
│   ├── p/flowrail/flowcurve/   # Pure composable curve math (128-bit MulDiv, 4 curves, ASCII charts)
│   ├── r/flowrail/flowusd/     # FlowUSD (GRC20) registered in r/nt/grc20reg/v0 with open faucet
│   ├── r/flowrail/flowrail/    # Core realm (O(1) stats, Epoch Unlock Index, M-of-N Committees, banker.IsCanonical, Pull-Safe Cancel)
│   ├── r/flowrail/flowdao/     # Multi-asset cross-realm DAO Governance & Treasury (ugnot + GRC20)
│   └── r/flowrail/flowreceipt/ # Canonical p/nt/grc721/v0 Stream Receipt NFT Vault ($FLOWREC)
├── sdk/                        # @flowrail/sdk — zero-dependency RPC client, BigInt curves, dynamic gas & tx builders (10/10 tests)
├── web/                        # Next.js 15 + Tailwind v4 dApp (Explorer, Curve Studio, Batch Payroll, FlowDAO, Unlock Calendar)
├── .github/workflows/ci.yml    # Automated CI: SDK tests + Next.js build + Live onyx-1 audit
├── scripts/
│   ├── test-gno.ps1           # Full GnoVM v1.8.0 test runner (28/28 tests)
│   ├── deploy-onyx.ps1        # One-command Onyx deployment & demo stream seeder
│   └── audit-live-onyx.mjs    # Live HTTPS on-chain solvency, Unlock Calendar & SDK bitwise parity verifier
├── SECURITY.md                # Capability-model threat model & mathematical invariants
└── plan.md                    # Concise build architecture plan
```

---

## Quickstart

### Run the Web App Locally (Connected to Live `onyx-1` V2 + FlowDAO)
```bash
cd web
npm install
npm run dev
# Open http://localhost:3000 — automatically streams live data from onyx-1!
```

### Deploy Your Own Instance to `onyx-1`
```powershell
gnokey add mykey
# Fund address at https://onyx.testnets.gno.land/faucet
powershell -ExecutionPolicy Bypass -File scripts/deploy-onyx.ps1 -KeyName mykey -SeedDemoStreams
```

---

## License

MIT

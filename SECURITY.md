# Flowrail V2 Security Architecture, Threat Model & Invariants

Flowrail V2 is engineered as a mainnet-grade financial primitive for Gno.land (`v1.8.0` / `onyx-1`), built around Gno's capability-based `realm` security model, `O(1)` accounting structures, and deterministic 128-bit integer arithmetic.

---

## 1. Mathematical & Accounting Invariants

Every state-mutating entrypoint preserves four strict invariants verified in `O(1)` via `VerifyAccounting(assetKey)`, paginated via `AuditStreamSum`, and stressed in `contracts/r/flowrail/flowrail/invariant_test.gno` and `scale_test.gno`:

1. **Global Ledger Conservation**
   $$\text{ActiveLocked} = \text{TotalDeposited} - \text{TotalWithdrawn} - \text{TotalRefunded}$$
2. **Stream Custody Decomposition**
   $$\sum_{s \in \text{Streams}(asset)} \text{RemainingLocked}(s) = \text{ActiveLocked}(asset)$$
   where $\text{RemainingLocked}(s) = \text{Deposit} - \text{Withdrawn} - \text{Refunded} - \text{SplitOut}$.
3. **On-Chain Solvency**
   $$\text{LiveCustodyBalance}(\text{realmAddr}, \text{asset}) \ge \text{ActiveLocked}(\text{asset})$$
4. **Unlock Calendar Conservation & Monotonic Vesting**
   - `flowcurve.VestedAt(spec, t)` is strictly bounded to $[0, \text{Deposit}]$ and monotonically non-decreasing in $t$.
   - All proportions use 128-bit overflow-safe `flowcurve.MulDiv` (`math/bits.Mul64` + `math/bits.Div64`) with zero floating-point operations.
   - `GetUnlockCalendar(assetKey)` guarantees $\text{ClaimableNow} + \text{Next24h} + \text{Next7d} + \text{Next30d} + \text{Next90d} + \text{Beyond90d} = \text{TotalLocked} = \text{ActiveLocked}$.
   - Stream splitting (`SplitStream`) settles accrued vested funds first, closes the parent with `SplitOut = unvested`, and allocates `keepAmt + childAmt == unvested` without double-counting `TotalDeposited`.

---

## 2. Gno v1.8.0 Capability-Model Hardening

| Threat Vector | Mitigation in Flowrail V2 |
| :--- | :--- |
| **Cross-Realm `OriginSend` Envelope Theft (MITM)** | EOA native `ugnot` deposits enforce `rlm.Previous().IsUserCall()` before reading `unsafe.OriginSend()`. Cross-realm DAO/Treasury callers use dedicated `CreateLinearFromRealm` / `CreateCliffFromRealm` entrypoints that require `cur.Previous().PkgPath() != ""`, validate `banker.IsCanonical(senderBanker)`, and verify exact custody balance delta (`after - before == amount`) so spoofed custom `Banker` structs are impossible. |
| **Cancel-Time Push-Transfer DoS (Griefing)** | V2 implements **Pull-Safe `Cancel`**: canceling freezes `CanceledVested = vestedNow`, refunds **only** the unvested portion to `Sender`, and leaves earned vested tokens safely in custody for the `Recipient` to pull via `Withdraw` / `WithdrawMax` / `WithdrawFor` at any time. A malicious or broken recipient/GRC20 hook can never block cancellation. |
| **Unbounded Cancel Risk for Contributors** | Senders can set a strictly monotonic **`CancelDeadline`** via `SetCancelDeadline(id, deadline)` (or at creation in `CreateLinearFromRealm` / `CreateCliffFromRealm`). Once set, `CancelDeadline` can only be shortened, never extended; once `now > CancelDeadline`, the stream becomes irrevocably uncancellable. |
| **DAO Single-Member Takeover, Sabotage & Phantom Ex-Member Votes** | Once multi-member governance is active (`memberCount > 1 || quorum > 1`), both `flowdao.AddMember` and `flowdao.CancelDAOStream` panic unconditionally; all membership/quorum changes (`ProposeMemberChange` → `VoteConfigProposal` → `ExecuteConfigProposal`) and stream cancellations (`ProposeCancelStream` → `VoteCancelProposal` → `ExecuteCancelProposal`) require quorum. All `Execute*` paths dynamically recount approvals strictly against the **current** `members` roster (`countActiveVotes`), invalidating expelled ex-member phantom votes immediately. |
| **Fee-on-Transfer / Rebasing GRC20 Solvency Break** | `pullFunds` verifies exact custody balance delta (`tok.BalanceOf(realmAddr)` before vs after `TransferFrom == amount`), atomically rejecting any fee-on-transfer or rebasing GRC20 that would break `LiveCustodyBalance >= ActiveLocked`. |
| **Single-Signer Milestone Risk & Committee Rug-Pull** | `CurveTranche` streams support delegating `ApproveMilestone` to an **immutable** on-chain **M-of-N Milestone Committee** (`SetMilestoneCommittee(id, membersCSV, threshold)`). Once configured, `SetMilestoneCommittee` cannot be overwritten by the sender, rejecting non-members and duplicate votes and unlocking only upon `votes >= threshold`. |
| **GRC721 Wrap Front-Running, Vault Fund Trapping & Collateral Rug-Pulls** | `flowrail` exposes single-use `ApproveOperator` + `TransferStreamFrom`, enabling `flowreceipt.Wrap(streamID)` to pull custody and mint GRC721 Receipt NFT strictly to `caller` in one atomic flow. When a vault code realm pulls custody into itself, `DisableExternalCrank` automatically locks out permissionless `WithdrawFor` (preventing third-party crankers from trapping funds inside `vaultAddr`; cleared upon `UnwrapStream`). `IsCollateralGrade` enforces 5 strict invariants (wrapped in `vaultAddr`, active with positive locked balance, irrevocable, `!Pausable`, and zero unapproved gated milestones). `UnwrapStream` settles Pull-Safe funds and burns cleanly with zero zombie NFTs. |
| **Unbounded `O(N)` Gas DoS & History-Day Pollution** | `flowrail` maintains incremental `O(1)` status counters (`statusCounts [5]uint64`), `O(1)` `VerifyAccounting(assetKey)`, `O(A)` `GetStatsJSON()`, a **Slope-Delta Difference Array** (`epochRateDeltaIndex`) + discrete unlock index (`epochDiscreteIndex`) with `MaxBackdateSec = 365 days` anti-pollution bound, cursor-paginated `GetUnlockCalendarPage`, paginated `ListUserStreamsPageJSON`, bounded `renderUser` (50 newest), and `AuditStreamSum`. |
| **TopUp Vesting-Jump & Exponential Split Distortion** | `TopUp` computes `extraDur` using overflow-safe ceiling arithmetic (`flowcurve.MulDivCeil`) so `VestedAfter(now) <= VestedBefore(now)` strictly holds with zero instantaneous retroactive vesting jump (verified in 120-step stateful fuzzing). `SplitStream` permits percentage splitting only on Linear and Cliff+Linear schedules (disallowing `CurveExponential` convexity resets). |
| **Overpayment & Fund-Stranding Trap** | Excess `ugnot` sent above the declared deposit is atomically refunded in `pullFunds`; unexpected coin denoms on native calls and any native coins attached to GRC20 calls are strictly rejected. |
| **Split-Spam / Cancel-Griefing Fanout** | `SplitStream` bounds nesting via `MaxSplitDepth = 3` (at most $2^3 = 8$ leaf streams), inherits parent `Sender`/`Cancelable`/`CancelDeadline`/`Pausable` policies, and preserves original shifted `Start` when splitting a `CurveCliffLinear` stream prior to its cliff so proportional catch-up is exact. |
| **GRC20 Spoofed Teller / Confused Deputy** | GRC20 assets are resolved exclusively through the canonical `gno.land/r/nt/grc20reg/v0` registry (`grc20reg.Get(key)`) and moved using `tok.RealmTeller(0, rlm)` bound to live `cur`. |
| **Banker Capability Persistence Leak** | `banker.NewBanker(banker.BankerTypeRealmSend, rlm)` is created transiently inside `pullFunds`/`pushFunds` (and inside `flowdao.ExecuteProposal`) and never stored in package-level state. |
| **Reentrancy** | All mutating entrypoints use an explicit `enterGuard()` / `defer exitGuard()` lock **plus** strict Checks-Effects-Interactions (stream state, status counters & `AssetAudit` are updated before `pushFunds`). |
| **State Mutation via Returned Pointers** | Read-only `GetStream(id)` returns a deep `Clone()` (including a cloned `Tranches` slice) so external realms cannot mutate internal storage. |
| **Pause Clock Drift / Jump Exploit** | `EffectiveTime` freezes at `PausedAt` while paused and shifts effective end forward by `TotalPaused` upon `Resume`, guaranteeing continuous accrual with zero jump. |

---

## 3. Verification Results

Run the full GnoVM `v1.8.0` test suite (**28/28 PASS** across `flowcurve`, `flowusd`, `flowrail`, `flowdao`, and `flowreceipt`, including a 120-step stateful randomized invariant fuzzer, cross-realm typed Go `StreamReceiver` hook reentrancy tests, and integer NPV valuation tests) and `@flowrail/sdk` suite (**11/11 PASS**):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-gno.ps1
```

And audit the live `onyx-1` deployment over HTTPS at any time:

```bash
node scripts/audit-live-onyx.mjs
```

- `TestConservationOfFundsInvariant` executes prime-amount deposits across Linear, Cliff, Cubic Exponential, Milestone Tranche, Batch Payroll with excess refund, partial withdrawals, **nested 2-level stream splits**, pause/resume, top-up, pull-safe cancel + post-cancel pull withdrawal, and full drain — asserting all invariants after every single transition down to `ActiveLocked == 0` (zero trapped dust).
- `TestO1ScalingAt200Streams` verifies constant-time `GetStatsJSON` / `VerifyAccounting` and paginated `AuditStreamSum` conservation at 200 concurrent streams.
- `TestCrossRealmDAOStreamingLifecycle` proves end-to-end multi-realm governance execution using canonical `banker.NewBanker(BankerTypeRealmSend, cur)` handoff.

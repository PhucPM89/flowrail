# Flowrail Architecture Plan

| Path | What | ~Lines |
| :--- | :--- | ---: |
| `contracts/p/flowrail/flowcurve/` | Pure composable integer streaming curves (Linear, Cliff, Milestone Tranche, Convex `t²/t³/t⁴`) + 128-bit `MulDiv` + ASCII charts + unit tests | 550 |
| `contracts/r/flowrail/flowusd/` | FlowUSD demo GRC20 token (`FUSD`) registered in `r/nt/grc20reg/v0` with open faucet for multi-asset streaming on `onyx-1` | 180 |
| `contracts/r/flowrail/flowrail/` | Core realm: `O(1)` accounting & `O(days)` Daily Epoch Unlock Index, cursor-paginated Unlock Calendar, M-of-N Milestone Committees, `banker.IsCanonical` & GRC20 cross-realm streaming, Pull-Safe `Cancel`, `CancelDeadline`, `WithdrawFor`, `SplitStream`, `Render()` + `txlink` | 2400 |
| `contracts/r/flowrail/flowdao/` | Multi-asset cross-realm DAO Governance & Treasury realm (`ugnot` + GRC20) executing contributor streams on Flowrail | 480 |
| `contracts/r/flowrail/flowreceipt/` | Canonical `p/nt/grc721/v0` Stream Receipt NFT Vault (`$FLOWREC`) with anti-frontrun wrap, `AAA IRREVOCABLE` collateral grading, permissionless `ClaimToOwner`, and `UnwrapStream` | 320 |
| `sdk/` | Zero-dependency TypeScript SDK (`@flowrail/sdk`): RPC client, BigInt curves, dynamic gas/deposit estimator, full tx builders & 10/10 unit/property tests | 750 |
| `web/` | Next.js 15 + Tailwind v4 dApp: live ticking explorer, Curve Studio, Batch Payroll, interactive FlowDAO Governance, Unlock Calendar & full V2 modal actions | 1900 |
| `.github/workflows/ci.yml`, `SECURITY.md`, `README.md` | Automated CI, capability-model threat model, mathematical invariants, live `onyx-1` proofs, and quickstart | 360 |

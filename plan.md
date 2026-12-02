# Flowrail Architecture Plan

| Path | What | ~Lines |
| :--- | :--- | ---: |
| `contracts/p/flowrail/flowcurve/` | Pure composable integer streaming curves (Linear, Cliff, Milestone Tranche, Convex `t²/t³/t⁴`) + 128-bit `MulDiv` + ASCII charts + unit tests | 550 |
| `contracts/r/flowrail/flowusd/` | FlowUSD demo GRC20 token (`FUSD`) registered in `r/nt/grc20reg/v0` with open faucet for multi-asset streaming on `onyx-1` | 180 |
| `contracts/r/flowrail/flowrail/` | Flowrail V2 core realm: `O(1)` status/solvency accounting, `banker.IsCanonical` cross-realm streaming, Pull-Safe `Cancel`, `CancelDeadline`, `WithdrawFor`, `SplitStream`, Proof-of-Lock Unlock Calendar, `Render()` + `txlink`, invariant & 200-stream scaling tests | 2100 |
| `contracts/r/flowrail/flowdao/` | Live cross-realm DAO Governance & Treasury realm executing contributor streams on Flowrail V2 via transient canonical `BankerTypeRealmSend` | 360 |
| `sdk/` | Zero-dependency TypeScript SDK (`@flowrail/sdk`): Onyx ABCI RPC queries, exact BigInt curve evaluator, Adena tx builders | 520 |
| `web/` | Next.js 15 + Tailwind v4 dApp: live ticking explorer, Curve Studio, DAO CSV Batch Payroll, Proof-of-Lock Unlock Calendar, FlowDAO inspector | 1600 |
| `SECURITY.md`, `README.md` | Capability-model threat model, mathematical invariants, live `onyx-1` deployment proofs, and quickstart | 320 |

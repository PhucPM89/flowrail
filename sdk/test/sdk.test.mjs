import test from "node:test";
import assert from "node:assert/strict";
import {
  vestedAtBigInt,
  withdrawableAtBigInt,
  formatTokenAmount,
  buildCreateLinearMsg,
  buildCreateTrancheMsg,
  buildBatchCreateLinearMsg,
  buildFusdApproveMsg,
  buildSetCancelDeadlineMsg,
  buildTopUpMsg,
  buildTransferRecipientMsg,
  buildDAOProposeStreamMsg,
  buildDAOProposeGRC20StreamMsg,
  buildDAOExecuteProposalMsg,
  buildSetMilestoneCommitteeMsg,
  buildReceiptWrapBundleMsgs,
  buildReceiptClaimToOwnerMsg,
  buildReceiptUnwrapMsg,
  estimateTxGasAndDeposits,
} from "../dist/index.js";

function makeBaseStream(overrides = {}) {
  return {
    id: 1,
    parentId: 0,
    sender: "g1sender",
    recipient: "g1recip",
    assetKey: "ugnot",
    symbol: "GNOT",
    decimals: 6,
    curveKind: 0,
    curveName: "Linear",
    deposit: "1000000",
    withdrawn: "0",
    refunded: "0",
    splitOut: "0",
    canceledVested: "0",
    remainingLocked: "1000000",
    vestedNow: "0",
    withdrawableNow: "0",
    flowRatePerSec: "0",
    progressBps: 0,
    start: 1_000,
    end: 2_000,
    effectiveEnd: 2_000,
    cliff: 0,
    cliffAmount: "0",
    power: 0,
    pausedAt: 0,
    totalPaused: 0,
    status: 0,
    statusName: "Active",
    cancelable: true,
    cancelDeadline: 0,
    pausable: true,
    transferable: true,
    createdAt: 1_000,
    canceledAt: 0,
    memo: "test",
    tranches: [],
    chainNow: 1_000,
    ...overrides,
  };
}

test("BigInt curve arithmetic handles >64-bit intermediate products without overflow", () => {
  const maxInt64 = 9_223_372_036_854_775_807n;
  const s = makeBaseStream({
    deposit: maxInt64.toString(),
    start: 1_000_000,
    end: 5_000_000,
    remainingLocked: maxInt64.toString(),
  });
  // 50% vested with huge 64-bit deposit => intermediate product is > 10^25 (no JS float loss!)
  assert.equal(vestedAtBigInt(s, 3_000_000), maxInt64 / 2n);
  assert.equal(vestedAtBigInt(s, 5_000_000), maxInt64);
});

test("Linear curve: monotonicity across 250 randomized schedules", () => {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  for (let i = 0; i < 250; i++) {
    const deposit = BigInt(1 + (rand() % 1_000_000_000));
    const start = 1_700_000_000 + (rand() % 100_000);
    const dur = 60 + (rand() % 10_000_000);
    const end = start + dur;
    const s = makeBaseStream({ deposit: deposit.toString(), start, end, effectiveEnd: end });

    assert.equal(vestedAtBigInt(s, start - 1), 0n);
    assert.equal(vestedAtBigInt(s, start), 0n);
    assert.equal(vestedAtBigInt(s, end), deposit);
    assert.equal(vestedAtBigInt(s, end + 9999), deposit);

    let prev = 0n;
    for (let step = 0; step <= 20; step++) {
      const t = start + Math.floor((dur * step) / 20);
      const v = vestedAtBigInt(s, t);
      assert.ok(v >= prev && v <= deposit, `Non-monotonic at step ${step}`);
      prev = v;
    }
  }
});

test("Cliff+Linear: proportional catch-up and custom lump-sum cliff", () => {
  // Proportional catch-up (cliffAmount = 0)
  const prop = makeBaseStream({
    curveKind: 1,
    deposit: "1000000",
    start: 1000,
    cliff: 1250,
    cliffAmount: "0",
    end: 2000,
  });
  assert.equal(vestedAtBigInt(prop, 1249), 0n);
  assert.equal(vestedAtBigInt(prop, 1250), 250_000n);
  assert.equal(vestedAtBigInt(prop, 1500), 500_000n);
  assert.equal(vestedAtBigInt(prop, 2000), 1_000_000n);

  // Custom 30% lump-sum cliff
  const custom = makeBaseStream({
    curveKind: 1,
    deposit: "1000000",
    start: 1000,
    cliff: 1250,
    cliffAmount: "300000",
    end: 2000,
  });
  assert.equal(vestedAtBigInt(custom, 1249), 0n);
  assert.equal(vestedAtBigInt(custom, 1250), 300_000n);
  // Halfway between cliff (1250) and end (2000) is 1625 => 300k + 350k = 650k
  assert.equal(vestedAtBigInt(custom, 1625), 650_000n);
  assert.equal(vestedAtBigInt(custom, 2000), 1_000_000n);
});

test("Exponential curves (t^2, t^3, t^4): convex back-loading & bounds", () => {
  for (const power of [2, 3, 4]) {
    const s = makeBaseStream({
      curveKind: 3,
      power,
      deposit: "1000000000",
      start: 1000,
      end: 2000,
    });
    const mid = vestedAtBigInt(s, 1500);
    // At t = 0.5: t^2 = 0.25, t^3 = 0.125, t^4 = 0.0625
    const expectedMid = 1_000_000_000n / (1n << BigInt(power));
    assert.equal(mid, expectedMid);
    assert.equal(vestedAtBigInt(s, 2000), 1_000_000_000n);
  }
});

test("Milestone Tranche: approval gates & time-lock enforcement", () => {
  const s = makeBaseStream({
    curveKind: 2,
    deposit: "4000000",
    start: 1000,
    end: 4000,
    tranches: [
      { index: 0, unlockAt: 1500, amount: "1000000", requireApproval: false, approved: false },
      { index: 1, unlockAt: 2500, amount: "1500000", requireApproval: true, approved: false },
      { index: 2, unlockAt: 3500, amount: "1500000", requireApproval: true, approved: true },
    ],
  });
  assert.equal(vestedAtBigInt(s, 1499), 0n);
  assert.equal(vestedAtBigInt(s, 1500), 1_000_000n);
  assert.equal(vestedAtBigInt(s, 2600), 1_000_000n); // Tranche 1 not approved
  assert.equal(vestedAtBigInt(s, 3600), 2_500_000n); // Tranche 0 + approved Tranche 2
});

test("Pause freeze and resume shift preserve continuous accrual", () => {
  const paused = makeBaseStream({
    deposit: "1000000",
    start: 1000,
    end: 2000,
    pausedAt: 1400,
    totalPaused: 100,
    status: 1,
  });
  // Effective time frozen at 1400 - 100 = 1300 regardless of future wall clock
  assert.equal(vestedAtBigInt(paused, 1400), 300_000n);
  assert.equal(vestedAtBigInt(paused, 9999), 300_000n);
});

test("Pull-Safe Cancel freezes vested balance for recipient pull withdrawal", () => {
  const canceled = makeBaseStream({
    deposit: "1000000",
    withdrawn: "100000",
    refunded: "600000",
    canceledVested: "400000",
    remainingLocked: "300000",
    status: 2,
    canceledAt: 1400,
  });
  // Even far past end time, vested stays frozen at canceledVested (400k), withdrawable = 300k
  assert.equal(vestedAtBigInt(canceled, 99999), 400_000n);
  assert.equal(withdrawableAtBigInt(canceled, 99999), 300_000n);
});

test("formatTokenAmount formats micro-units cleanly with commas", () => {
  assert.equal(formatTokenAmount("1234567", 6, 4), "1.2345");
  assert.equal(formatTokenAmount("3000500000", 6, 2), "3,000.50");
  assert.equal(formatTokenAmount("0", 6, 2), "0.00");
});

test("Dynamic gas & deposit estimator keeps FUSD Approve+Create affordable and scales Batch", () => {
  // Single FUSD Approve + CreateLinear should NOT require 11.5 GNOT or 1.5 GNOT gasFee
  const fusdMsgs = [
    buildFusdApproveMsg("g1caller", "gno.land/r/u/flowusd", "g1custody", "3000000000"),
    buildCreateLinearMsg({
      caller: "g1caller",
      pkgPath: "gno.land/r/u/flowrail/v2",
      recipient: "g1recip",
      assetKey: "gno.land/r/u/flowusd.FUSD",
      amount: "3000000000",
      start: 0,
      end: 86400,
      cancelable: true,
      pausable: true,
      transferable: true,
      memo: "Payroll",
    }),
  ];
  const est = estimateTxGasAndDeposits(fusdMsgs);
  assert.equal(est.messages[0].value.max_deposit, "350000ugnot");
  assert.equal(est.messages[1].value.max_deposit, "2500000ugnot");
  // Gas fee should be realistic (~0.044 GNOT), well below 0.1 GNOT
  assert.ok(est.gasFee >= 35_000 && est.gasFee < 100_000, `Unexpected gasFee: ${est.gasFee}`);

  // 10-recipient BatchCreateLinear should dynamically scale gasWanted > 100M
  const batchMsg = buildBatchCreateLinearMsg({
    caller: "g1caller",
    pkgPath: "gno.land/r/u/flowrail/v2",
    recipients: Array.from({ length: 10 }, (_, i) => `g1recip${i}`),
    amounts: Array.from({ length: 10 }, () => "1000000"),
    assetKey: "ugnot",
    start: 0,
    end: 86400,
    cancelable: true,
    pausable: true,
    transferable: true,
    memo: "DAO Batch",
  });
  const batchEst = estimateTxGasAndDeposits([batchMsg]);
  assert.ok(batchEst.gasWanted >= 120_000_000, `Batch gas too low: ${batchEst.gasWanted}`);
  assert.ok(batchEst.gasFee >= batchEst.gasWanted / 1000, "gasFee must cover onyx-1 1ugnot/1000gas");

  // V2 + FlowDAO tx builders
  assert.equal(buildSetCancelDeadlineMsg("g1a", "p", 3, 9999).value.func, "SetCancelDeadline");
  assert.equal(buildTopUpMsg("g1a", "p", 3, "500000", true).value.send, "500000ugnot");
  assert.equal(buildTransferRecipientMsg("g1a", "p", 3, "g1b").value.func, "TransferStream");
  assert.equal(
    buildDAOProposeStreamMsg({
      caller: "g1a",
      daoPkgPath: "d",
      recipient: "g1b",
      amountUgnot: "1000000",
      durationSec: 604800,
      cancelable: true,
      cancelWindowSec: 86400,
      memo: "Grant",
    }).value.args.length,
    6
  );
  assert.equal(buildDAOExecuteProposalMsg("g1a", "d", 1).value.func, "ExecuteProposal");
  assert.equal(
    buildCreateTrancheMsg({
      caller: "g1a",
      pkgPath: "p",
      recipient: "g1b",
      assetKey: "ugnot",
      totalAmount: "1000",
      start: 10,
      end: 100,
      unlockAtsCSV: "50,100",
      amountsCSV: "500,500",
      approvalsCSV: "0,1",
      cancelable: true,
      transferable: true,
      memo: "m",
    }).value.send,
    "1000ugnot"
  );
});

test("Phase 2 tx builders: M-of-N Committee, Multi-Asset GRC20 DAO & Atomic GRC721 Receipt Wrap", () => {
  const comm = buildSetMilestoneCommitteeMsg("g1s", "r/flowrail", 4, ["g1a", "g1b", "g1c"], 2);
  assert.equal(comm.value.func, "SetMilestoneCommittee");
  assert.deepEqual(comm.value.args, ["4", "g1a,g1b,g1c", "2"]);

  const grc20Prop = buildDAOProposeGRC20StreamMsg({
    caller: "g1a",
    daoPkgPath: "r/flowdao",
    assetKey: "gno.land/r/u/flowusd.FUSD",
    recipient: "g1b",
    amount: "3000000000",
    durationSec: 604800,
    cancelable: true,
    cancelWindowSec: 86400,
    memo: "Stablecoin Grant",
  });
  assert.equal(grc20Prop.value.func, "ProposeGRC20Stream");
  assert.equal(grc20Prop.value.args.length, 7);

  const wrapMsgs = buildReceiptWrapBundleMsgs({
    caller: "g1alice",
    flowrailPkgPath: "r/flowrail",
    receiptPkgPath: "r/flowreceipt",
    receiptVaultAddr: "g1vault",
    streamId: 2,
  });
  assert.equal(wrapMsgs.length, 2);
  assert.deepEqual(
    wrapMsgs.map((m) => m.value.func),
    ["ApproveOperator", "Wrap"]
  );
  assert.equal(buildReceiptClaimToOwnerMsg("g1bob", "r/flowreceipt", 2).value.func, "ClaimToOwner");
  assert.equal(buildReceiptUnwrapMsg("g1bob", "r/flowreceipt", 2).value.func, "UnwrapStream");
});

test("vestedAtBigInt safely floors fractional 60fps browser timestamps (no BigInt RangeError)", () => {
  const s = makeBaseStream({ deposit: "1000000", start: 1000, end: 2000 });
  assert.equal(vestedAtBigInt(s, 1500.789), 500_000n);
  assert.equal(withdrawableAtBigInt(s, 1500.789), 500_000n);
});

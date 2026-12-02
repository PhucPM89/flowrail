/**
 * Live On-Chain Audit & Bitwise Parity Verifier against Gno.land Onyx Testnet (onyx-1).
 *
 * Queries the real deployed Flowrail realm over HTTPS RPC and verifies:
 *  1. Protocol stats & per-asset on-chain solvency (`solvent === true`, `liveBalance >= activeLocked`)
 *  2. Exact 1:1 BigInt bitwise parity between @flowrail/sdk (`vestedAtBigInt` / `withdrawableAtBigInt`)
 *     and live GnoVM `flowcurve.VestedAt` across every deployed stream and curve type
 *  3. User index queries (`ListUserStreamsJSON`) and native `vm/qrender` `:audit` output
 */
import { FlowrailClient, vestedAtBigInt, withdrawableAtBigInt } from "../sdk/dist/index.js";

const RPC_URL = process.env.GNO_RPC_URL || "https://rpc.onyx.testnets.gno.land";
const REALM_PATH =
  process.env.FLOWRAIL_PKG_PATH ||
  "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowrail/v3";
const DAO_PATH =
  process.env.FLOWDAO_PKG_PATH ||
  "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowdao/v3";
const RECEIPT_PATH =
  process.env.FLOWRECEIPT_PKG_PATH ||
  "gno.land/r/g194547p4px66um57wdh9a58hlqkgckza77mgu58/flowreceipt";
const DEPLOYER =
  process.env.FLOWRAIL_DEPLOYER ||
  "g194547p4px66um57wdh9a58hlqkgckza77mgu58";

async function main() {
  const client = new FlowrailClient({ rpcUrl: RPC_URL, realmPkgPath: REALM_PATH });
  const daoClient = new FlowrailClient({ rpcUrl: RPC_URL, realmPkgPath: DAO_PATH });
  const receiptClient = new FlowrailClient({ rpcUrl: RPC_URL, realmPkgPath: RECEIPT_PATH });

  console.log(`Auditing live V3 realm ${REALM_PATH} via ${RPC_URL}...\n`);

  const stats = await client.getStats();
  console.log("Protocol Stats:", {
    realmAddr: stats.realmAddr,
    chainNow: stats.chainNow,
    totalStreams: stats.totalStreams,
    active: stats.active,
    paused: stats.paused,
    canceled: stats.canceled,
    depleted: stats.depleted,
    split: stats.split,
  });

  let failures = 0;
  if (stats.totalStreams < 4) {
    console.error(`Expected at least 4 live streams, got ${stats.totalStreams}`);
    failures++;
  }
  const statusSum = stats.active + stats.paused + stats.canceled + stats.depleted + stats.split;
  if (statusSum !== stats.totalStreams) {
    console.error(`O(1) status counter mismatch: sum=${statusSum} vs total=${stats.totalStreams}`);
    failures++;
  }

  for (const a of stats.assets) {
    const ok = a.solvent && BigInt(a.liveBalance) >= BigInt(a.activeLocked);
    console.log(
      `  [Asset ${a.symbol}] deposited=${a.totalDeposited} withdrawn=${a.totalWithdrawn} refunded=${a.totalRefunded} locked=${a.activeLocked} live=${a.liveBalance} solvent=${ok}`
    );
    if (!ok) failures++;

    // Verify V2 Proof-of-Lock Forward Unlock Calendar
    const cal = await client.getUnlockCalendar(a.assetKey);
    const bucketSum =
      BigInt(cal.claimableNow) +
      BigInt(cal.next24h) +
      BigInt(cal.next7d) +
      BigInt(cal.next30d) +
      BigInt(cal.next90d) +
      BigInt(cal.beyond90d);
    const calOk = bucketSum === BigInt(cal.totalLocked) && BigInt(cal.totalLocked) === BigInt(a.activeLocked);
    console.log(
      `  [UnlockCalendar ${cal.symbol}] totalLocked=${cal.totalLocked} claimableNow=${cal.claimableNow} 24h=${cal.next24h} 7d=${cal.next7d} 30d=${cal.next30d} 90d=${cal.next90d} >90d=${cal.beyond90d} conservation=${calOk ? "EXACT" : "MISMATCH"}`
    );
    if (!calOk) failures++;
  }

  const streams = await client.listStreams(0, 100);
  console.log(`\nChecking bitwise curve parity across ${streams.length} live on-chain streams:`);
  let crossRealmStreams = 0;
  for (const s of streams) {
    const sdkVested = vestedAtBigInt(s, s.chainNow);
    const chainVested = BigInt(s.vestedNow);
    const sdkWit = withdrawableAtBigInt(s, s.chainNow);
    const chainWit = BigInt(s.withdrawableNow);
    const vOk = sdkVested === chainVested;
    const wOk = sdkWit === chainWit;
    if (!vOk || !wOk) failures++;
    if (s.sender !== DEPLOYER) crossRealmStreams++;
    console.log(
      `  Stream #${s.id} (${s.curveName} | ${s.statusName} | ${s.symbol} | sender=${s.sender === DEPLOYER ? "EOA" : "FLOWDAO_REALM"}): ` +
        `vested=${vOk ? "EXACT" : "MISMATCH"} (${sdkVested}==${chainVested}) | ` +
        `withdrawable=${wOk ? "EXACT" : "MISMATCH"} (${sdkWit}==${chainWit})` +
        (s.cancelDeadline > 0 ? ` | cancelDeadline=${s.cancelDeadline}` : "") +
        (BigInt(s.withdrawn) > 0n ? ` | withdrawn=${s.withdrawn}` : "")
    );
  }
  console.log(`\nCross-realm DAO streams detected: ${crossRealmStreams}`);
  if (crossRealmStreams < 1) {
    console.error("Expected at least 1 cross-realm FlowDAO stream");
    failures++;
  }

  const deployerStreams = await client.listUserStreams(DEPLOYER, "sender");
  console.log(`Sender index check (EOA ${DEPLOYER}): ${deployerStreams.length} streams`);
  if (deployerStreams.length + crossRealmStreams !== stats.totalStreams) {
    console.error(`Expected EOA (${deployerStreams.length}) + Cross-Realm (${crossRealmStreams}) == ${stats.totalStreams}`);
    failures++;
  }

  const auditMd = await client.qrender("audit");
  const auditPass = auditMd.includes("PASS") && !auditMd.includes("FAIL");
  console.log(`Live vm/qrender :audit check: ${auditPass ? "PASS" : "FAIL"}`);
  if (!auditPass) failures++;

  const lockMd = await client.qrender("lock/ugnot");
  const lockOk = lockMd.includes("Proof-of-Lock") && lockMd.includes("GNOT");
  console.log(`Live vm/qrender :lock/ugnot check: ${lockOk ? "PASS" : "FAIL"}`);
  if (!lockOk) failures++;

  const daoMd = await daoClient.qrender("");
  const daoOk = daoMd.includes("FlowDAO") && daoMd.includes("Executed");
  console.log(`Live vm/qrender flowdao/v2 check: ${daoOk ? "PASS" : "FAIL"}`);
  if (!daoOk) failures++;

  // Verify V3 FlowDAO JSON + live Typed Go StreamReceiver Hook settlement
  const daoJsonRaw = await daoClient.qeval("GetDAOStateJSON()");
  const daoJsonStr = JSON.parse(daoJsonRaw.slice(daoJsonRaw.indexOf('"'), daoJsonRaw.lastIndexOf('"') + 1));
  const daoState = JSON.parse(daoJsonStr);
  const hookOk = daoState.hookActive === true && daoState.streamedInCount >= 1 && BigInt(daoState.streamedInTotal) > 0n;
  console.log(
    `Live Typed Go StreamReceiver Hook check: hookActive=${daoState.hookActive} settlements=${daoState.streamedInCount} total=${daoState.streamedInTotal} (${hookOk ? "PASS" : "FAIL"})`
  );
  if (!hookOk) failures++;

  // Verify V3 GRC721 Receipt Vault ($FLOWREC) + live AAA IRREVOCABLE NPV @ 10% APR
  const recJsonRaw = await receiptClient.qeval("GetVaultStateJSON(1000)");
  const recJsonStr = JSON.parse(recJsonRaw.slice(recJsonRaw.indexOf('"'), recJsonRaw.lastIndexOf('"') + 1));
  const recState = JSON.parse(recJsonStr);
  const aaaReceipt = recState.receipts.find((r) => r.collateralGrade === true && BigInt(r.totalNpv) > 0n);
  const recOk = recState.totalSupply >= 1 && Boolean(aaaReceipt);
  console.log(
    `Live GRC721 FlowReceipt ($FLOWREC) + NPV check: supply=${recState.totalSupply} aaaNpv=${aaaReceipt ? aaaReceipt.totalNpv : 0} haircutBps=${aaaReceipt ? aaaReceipt.haircutBps : 0} (${recOk ? "PASS" : "FAIL"})`
  );
  if (!recOk) failures++;

  if (failures > 0) {
    console.error(`\nAUDIT FAILED with ${failures} issue(s).`);
    process.exit(1);
  }
  console.log("\nALL LIVE ONYX-1 V3 + FLOWDAO + FLOWRECEIPT AUDIT CHECKS PASSED (0 discrepancies).");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

package flowrail

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/r/flowrail/flowusd"
)

func resetState() {
	streams = avl.NewTree()
	senderIndex = avl.NewTree()
	recipientIndex = avl.NewTree()
	assetStreamIndex = avl.NewTree()
	epochRateDeltaIndex = avl.NewTree()
	epochDiscreteIndex = avl.NewTree()
	assetAudits = avl.NewTree()
	receiverHooks = avl.NewTree()
	statusCounts = [5]uint64{}
	nextStreamID = 0
	reentrancyLock = false
}

var (
	testNow    int64 = 10_000
	lastSender       = testutils.TestAddress("default_user")
)

func setTime(ts int64) {
	testNow = ts
	ctx := testing.GetContext()
	ctx.Time = time.Unix(ts, 0)
	ctx.OriginCaller = lastSender
	ctx.CurrentRealm = testing.NewUserRealm(lastSender)
	testing.SetContext(ctx)
}

// simulateUserSend mimics a real Gno MsgCall with -send <amount>ugnot:
// the runtime credits realmAddr with the sent coins and sets OriginSend + UserRealm
// in a single context update (preserving testNow).
func simulateUserSend(sender address, ugnot int64) {
	lastSender = sender
	var coins chain.Coins
	if ugnot > 0 {
		coins = chain.Coins{chain.NewCoin("ugnot", ugnot)}
		testing.IssueCoins(realmAddr, coins)
	}
	ctx := testing.GetContext()
	ctx.Time = time.Unix(testNow, 0)
	ctx.OriginCaller = sender
	ctx.CurrentRealm = testing.NewUserRealm(sender)
	ctx.OriginSend = coins
	testing.SetContext(ctx)
}

func assertPanics(t *testing.T, label string, fn func()) {
	t.Helper()
	if r := revive(fn); r == nil {
		t.Fatalf("%s: expected panic, got none", label)
	}
}

func TestNativeLinearLifecycleAndExcessRefund(cur realm, t *testing.T) {
	resetState()
	alice := testutils.TestAddress("alice_lin")
	bob := testutils.TestAddress("bob_lin")

	// Send 1.5M ugnot for a 1.0M stream -> 0.5M excess must be refunded to alice.
	setTime(10_000)
	simulateUserSend(alice, 1_500_000)

	id := CreateLinear(cross(cur), bob, "ugnot", 1_000_000, 10_000, 11_000, true, true, true, "Core contributor payroll")
	if id != 1 {
		t.Fatalf("expected id 1, got %d", id)
	}

	ro := banker.NewReadonlyBanker()
	if got := ro.GetCoin(alice, "ugnot"); got != 500_000 {
		t.Fatalf("expected alice excess refund 500000, got %d", got)
	}
	if ok, msg := VerifyAccounting("ugnot"); !ok {
		t.Fatalf("accounting failed: %s", msg)
	}

	// Halfway through: 500k vested.
	setTime(10_500)
	if w := WithdrawableNow(id); w != 500_000 {
		t.Fatalf("expected 500000 withdrawable, got %d", w)
	}

	// Unauthorized withdraw must panic.
	simulateUserSend(alice, 0)
	assertPanics(t, "non-recipient withdraw", func() {
		WithdrawMax(cross(cur), id)
	})

	// Bob withdraws 200k partially.
	simulateUserSend(bob, 0)
	got := Withdraw(cross(cur), id, 200_000)
	if got != 200_000 {
		t.Fatalf("expected 200000 withdrawn, got %d", got)
	}
	if bal := ro.GetCoin(bob, "ugnot"); bal != 200_000 {
		t.Fatalf("expected bob balance 200000, got %d", bal)
	}

	// After end: withdraw remaining 800k -> stream becomes Depleted.
	setTime(12_000)
	simulateUserSend(bob, 0)
	got2 := WithdrawMax(cross(cur), id)
	if got2 != 800_000 {
		t.Fatalf("expected 800000 final withdrawal, got %d", got2)
	}
	st := GetStream(id)
	if st.Status != StatusDepleted || st.RemainingLocked() != 0 {
		t.Fatalf("expected depleted stream, got status=%s rem=%d", st.Status.String(), st.RemainingLocked())
	}
	if ok, msg := VerifyAccounting("ugnot"); !ok {
		t.Fatalf("accounting failed: %s", msg)
	}
}

func TestPauseResumeTopUpAndCancel(cur realm, t *testing.T) {
	resetState()
	alice := testutils.TestAddress("alice_prt")
	bob := testutils.TestAddress("bob_prt")

	setTime(20_000)
	simulateUserSend(alice, 1_000_000)

	id := CreateLinear(cross(cur), bob, "ugnot", 1_000_000, 20_000, 21_000, true, true, true, "Pausable stream")

	// Pause at 30% (t=20300 -> 300k vested).
	setTime(20_300)
	simulateUserSend(alice, 0)
	Pause(cross(cur), id)

	// Advance 500s while paused -> still frozen at 300k.
	setTime(20_800)
	if w := WithdrawableNow(id); w != 300_000 {
		t.Fatalf("paused stream should stay at 300000, got %d", w)
	}

	// Resume at t=20800 -> effective end shifts to 21500.
	simulateUserSend(alice, 0)
	Resume(cross(cur), id)
	if w := WithdrawableNow(id); w != 300_000 {
		t.Fatalf("resume must not jump: expected 300000, got %d", w)
	}

	// TopUp by +500k -> extends duration by +500s (End 21000 -> 21500, effective end 22000).
	simulateUserSend(alice, 500_000)
	TopUp(cross(cur), id, 500_000)
	simulateUserSend(alice, 0)
	if w := WithdrawableNow(id); w != 300_000 {
		t.Fatalf("topup must preserve accrued 300000, got %d", w)
	}

	// Advance 200s (t=21000 -> effective 20500 -> 500s elapsed at 1000/s = 500k vested).
	// Pull-Safe Cancel: sender receives 1,000,000 refund immediately; recipient's 500,000 remains safely claimable!
	setTime(21_000)
	simulateUserSend(alice, 0)
	claimable, refund := Cancel(cross(cur), id)
	if claimable != 500_000 || refund != 1_000_000 {
		t.Fatalf("cancel expected claimable=500000 refund=1000000, got claimable=%d refund=%d", claimable, refund)
	}
	if w := WithdrawableNow(id); w != 500_000 {
		t.Fatalf("expected 500000 pull-claimable after cancel, got %d", w)
	}
	// Permissionless WithdrawFor cranker (triggered by alice!) pays bob his 500k vested balance.
	paid := WithdrawFor(cross(cur), id)
	if paid != 500_000 {
		t.Fatalf("WithdrawFor expected 500000, got %d", paid)
	}
	if ok, msg := AuditStreamSum("ugnot"); !ok {
		t.Fatalf("accounting failed after pull-safe cancel + WithdrawFor: %s", msg)
	}
}

func TestGRC20CliffAndMilestoneTranche(cur realm, t *testing.T) {
	resetState()
	dao := testutils.TestAddress("dao_grc20")
	dev := testutils.TestAddress("dev_grc20")

	// Mint FUSD from faucet and approve flowrail realm.
	setTime(30_000)
	simulateUserSend(dao, 0)
	flowusd.Faucet(cross(cur), 2_000_000)
	flowusd.Approve(cross(cur), realmAddr, 2_000_000)

	key := flowusd.TokenKey()

	// 1) Cliff+Linear GRC20 stream (1M FUSD, custom 250k cliff at +200s, ends +1000s).
	cliffID := CreateCliff(cross(cur), dev, key, 1_000_000, 30_000, 30_200, 250_000, 31_000, true, false, true, "Grant cliff")
	setTime(30_199)
	if w := WithdrawableNow(cliffID); w != 0 {
		t.Fatalf("before cliff expected 0, got %d", w)
	}
	setTime(30_200)
	if w := WithdrawableNow(cliffID); w != 250_000 {
		t.Fatalf("at cliff expected 250000, got %d", w)
	}

	// 2) Milestone-gated Tranche GRC20 stream (1M FUSD across 2 milestones).
	simulateUserSend(dao, 0)
	trancheID := CreateTranche(
		cross(cur), dev, key,
		30_000, 32_000,
		"30500,31500", "400000,600000", "0,1",
		true, true, "Milestone grant",
	)
	setTime(31_600)
	// Milestone 0 (time-only) unlocked = 400k; Milestone 1 awaits approval.
	if w := WithdrawableNow(trancheID); w != 400_000 {
		t.Fatalf("expected 400000 before milestone 1 approval, got %d", w)
	}
	simulateUserSend(dao, 0)
	ApproveMilestone(cross(cur), trancheID, 1)
	if w := WithdrawableNow(trancheID); w != 1_000_000 {
		t.Fatalf("expected 1000000 after milestone approval, got %d", w)
	}

	simulateUserSend(dev, 0)
	WithdrawMax(cross(cur), trancheID)
	if bal := flowusd.BalanceOf(dev); bal != 1_000_000 {
		t.Fatalf("expected dev FUSD balance 1000000, got %d", bal)
	}
	if ok, msg := VerifyAccounting(key); !ok {
		t.Fatalf("GRC20 accounting failed: %s", msg)
	}
}

func TestComposableSplitTransferAndBatchPayroll(cur realm, t *testing.T) {
	resetState()
	treasury := testutils.TestAddress("treasury_split")
	alice := testutils.TestAddress("alice_split")
	bob := testutils.TestAddress("bob_split")
	carol := testutils.TestAddress("carol_split")

	setTime(40_000)
	simulateUserSend(treasury, 3_000_000)

	// Batch payroll: 2M to alice, 1M to bob in 1 atomic tx.
	idsCSV := BatchCreateLinear(
		cross(cur),
		alice.String()+","+bob.String(),
		"2000000,1000000",
		"ugnot",
		40_000, 41_000,
		true, true, true,
		"December DAO Payroll",
	)
	if idsCSV != "1,2" {
		t.Fatalf("expected batch ids 1,2 got %s", idsCSV)
	}

	// At 25% (t=40250), alice has 500k vested and 1.5M unvested.
	// Alice splits 30% (3000 bps) of her future stream to carol (subcontractor).
	setTime(40_250)
	simulateUserSend(alice, 0)
	keepID, childID := SplitStream(cross(cur), 1, carol, 3000)

	parent := GetStream(1)
	keep := GetStream(keepID)
	child := GetStream(childID)

	if parent.Status != StatusSplit || parent.Withdrawn != 500_000 || parent.SplitOut != 1_500_000 || parent.RemainingLocked() != 0 {
		t.Fatalf("unexpected parent state after split: %+v", parent)
	}
	if keep.Spec.Deposit != 1_050_000 || child.Spec.Deposit != 450_000 || child.Recipient != carol {
		t.Fatalf("unexpected split children: keep=%d child=%d", keep.Spec.Deposit, child.Spec.Deposit)
	}

	// Carol transfers her child stream to bob.
	simulateUserSend(carol, 0)
	TransferStream(cross(cur), childID, bob)
	if GetStream(childID).Recipient != bob {
		t.Fatalf("expected child stream transferred to bob")
	}

	// At end (t=41000), alice claims keepID (1.05M) and bob claims stream 2 (1M) + childID (450k).
	setTime(41_000)
	simulateUserSend(alice, 0)
	WithdrawMax(cross(cur), keepID)
	simulateUserSend(bob, 0)
	WithdrawMax(cross(cur), 2)
	WithdrawMax(cross(cur), childID)

	ro := banker.NewReadonlyBanker()
	if got := ro.GetCoin(alice, "ugnot"); got != 1_550_000 {
		t.Fatalf("expected alice total 1550000, got %d", got)
	}
	if got := ro.GetCoin(bob, "ugnot"); got != 1_450_000 {
		t.Fatalf("expected bob total 1450000, got %d", got)
	}
	if ok, msg := VerifyAccounting("ugnot"); !ok {
		t.Fatalf("conservation invariant violated after split+transfer: %s", msg)
	}
}

func TestRenderAndJSONQueries(cur realm, t *testing.T) {
	resetState()
	alice := testutils.TestAddress("alice_ren")
	bob := testutils.TestAddress("bob_ren")

	setTime(50_000)
	simulateUserSend(alice, 1_000_000)

	id := CreateExponential(cross(cur), bob, "ugnot", 1_000_000, 50_000, 51_000, 2, true, true, true, "Back-loaded retention")

	setTime(50_500)
	home := Render("")
	if !strings.Contains(home, "Flowrail") || !strings.Contains(home, "PASS") {
		t.Fatalf("unexpected home render:\n%s", home)
	}
	detail := Render("stream/1")
	if !strings.Contains(detail, "Live Vesting Curve") || !strings.Contains(detail, "Withdraw Max") {
		t.Fatalf("unexpected detail render:\n%s", detail)
	}
	userPage := Render("user/" + bob.String())
	if !strings.Contains(userPage, "Incoming (Recipient)") {
		t.Fatalf("unexpected user render:\n%s", userPage)
	}
	auditPage := Render("audit")
	if !strings.Contains(auditPage, "PASS") {
		t.Fatalf("unexpected audit render:\n%s", auditPage)
	}

	j := GetStreamJSON(id)
	if !strings.Contains(j, `"curveName":"Exponential"`) || !strings.Contains(j, `"vestedNow":"250000"`) {
		t.Fatalf("unexpected stream JSON: %s", j)
	}
	stats := GetStatsJSON()
	if !strings.Contains(stats, `"solvent":true`) {
		t.Fatalf("unexpected stats JSON: %s", stats)
	}
}

func TestAuditAdversarialEdgeCases(cur realm, t *testing.T) {
	resetState()
	sender := testutils.TestAddress("adv_sender")
	bob := testutils.TestAddress("adv_bob")
	carol := testutils.TestAddress("adv_carol")
	dave := testutils.TestAddress("adv_dave")

	// 1. Pre-cliff split on proportional Cliff+Linear MUST preserve exact 25% catch-up at cliff.
	setTime(60_000)
	simulateUserSend(sender, 1_000_000)
	cliffID := CreateCliff(cross(cur), bob, "ugnot", 1_000_000, 60_000, 60_250, 0, 61_000, true, true, true, "pre-cliff")

	// Split 50% at t=60_200 (before cliff at 60_250).
	setTime(60_200)
	simulateUserSend(bob, 0)
	keepID, childID := SplitStream(cross(cur), cliffID, carol, 5000)

	// At cliff t=60_250, BOTH 500k streams must unlock exact 25% = 125_000 each (250_000 combined).
	setTime(60_250)
	if w := WithdrawableNow(keepID); w != 125_000 {
		t.Fatalf("pre-cliff split lost catch-up on keep stream: expected 125000, got %d", w)
	}
	if w := WithdrawableNow(childID); w != 125_000 {
		t.Fatalf("pre-cliff split lost catch-up on child stream: expected 125000, got %d", w)
	}

	// 2. Enforce MaxSplitDepth (3): depth 1 -> 2 -> 3 allowed, depth 4 MUST panic.
	setTime(60_300)
	simulateUserSend(carol, 0)
	_, d2 := SplitStream(cross(cur), childID, dave, 5000) // depth 2
	simulateUserSend(dave, 0)
	_, d3 := SplitStream(cross(cur), d2, bob, 5000) // depth 3
	simulateUserSend(bob, 0)
	assertPanics(t, "exceed MaxSplitDepth", func() {
		SplitStream(cross(cur), d3, carol, 5000) // depth 4 -> must panic
	})

	// 3. Accidental native ugnot attached to a GRC20 stream MUST panic (prevents fund stranding).
	setTime(60_400)
	simulateUserSend(sender, 0)
	flowusd.Faucet(cross(cur), 1_000_000)
	flowusd.Approve(cross(cur), realmAddr, 1_000_000)
	simulateUserSend(sender, 500_000) // accidental ugnot!
	assertPanics(t, "native coins sent to GRC20 stream", func() {
		CreateLinear(cross(cur), bob, flowusd.TokenKey(), 500_000, 60_400, 61_400, true, true, true, "bad send")
	})

	if ok, msg := VerifyAccounting("ugnot"); !ok {
		t.Fatalf("ugnot accounting broken after adversarial tests: %s", msg)
	}

	// 4. Round-4 Regression: Non-divisible TopUp MUST NOT cause an instant retroactive vesting jump!
	resetState()
	setTime(1_796_000_000)
	simulateUserSend(sender, 1_000)
	topID := CreateLinear(cross(cur), bob, "ugnot", 1_000, 1_796_000_000, 1_796_000_100, true, true, true, "topup precision")
	setTime(1_796_000_090)
	vestedBefore := GetStream(topID).VestedAt(1_796_000_090)
	simulateUserSend(sender, 19)
	TopUp(cross(cur), topID, 19)
	vestedAfter := GetStream(topID).VestedAt(1_796_000_090)
	if vestedAfter > vestedBefore {
		t.Fatalf("TopUp caused instant vesting jump: before=%d after=%d", vestedBefore, vestedAfter)
	}

	// 5. Round-4 Regression: Splitting CurveExponential MUST panic (prevents convexity reset rug).
	simulateUserSend(sender, 1_000_000)
	expID := CreateExponential(cross(cur), bob, "ugnot", 1_000_000, 1_796_000_090, 1_796_010_090, 3, false, false, true, "cubic")
	setTime(1_796_005_090)
	simulateUserSend(bob, 0)
	assertPanics(t, "split exponential stream", func() {
		SplitStream(cross(cur), expID, carol, 5000)
	})

	// 6. Round-4 Regression: Absurd >365d backdating (history-day DoS pollution) MUST panic.
	simulateUserSend(sender, 1_000_000)
	assertPanics(t, "backdate > 365 days", func() {
		CreateLinear(cross(cur), bob, "ugnot", 1_000_000, 86400, 1_796_010_000, true, false, true, "history dos")
	})

	// 7. Paginated ListUserStreamsPageJSON returns valid bounded slice
	page := ListUserStreamsPageJSON(bob, "recipient", 0, 1)
	if !strings.HasPrefix(page, "[{") || !strings.HasSuffix(page, "}]") {
		t.Fatalf("unexpected paginated user streams JSON: %s", page)
	}
}

func TestEOACannotRegisterReceiverHook(cur realm, t *testing.T) {
	resetState()
	sender := testutils.TestAddress("hook_sender")
	setTime(1_796_000_000)

	// EOA cannot register a receiver hook (strictly restricted to code realms)
	simulateUserSend(sender, 0)
	assertPanics(t, "EOA register hook", func() {
		RegisterReceiverHook(cross(cur), StreamReceiverFunc(func(cur realm, sid uint64, asset string, amt int64) {}))
	})
	if HasReceiverHook(sender) {
		t.Fatalf("EOA must never be registered as receiver hook")
	}
}

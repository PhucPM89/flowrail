package flowdao

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/r/flowrail/flowrail"
	"gno.land/r/flowrail/flowusd"
)

func TestCrossRealmDAOStreamingLifecycle(cur realm, t *testing.T) {
	founder := testutils.TestAddress("dao_founder")
	member2 := testutils.TestAddress("dao_member2")
	contrib := testutils.TestAddress("dao_contrib")

	// Register founder in test context
	members.Set(founder.String(), true)
	memberCount = 1
	quorum = 1

	t0 := int64(500_000)
	setCtx := func(caller address, sendUgnot int64, ts int64) {
		var coins chain.Coins
		if sendUgnot > 0 {
			coins = chain.Coins{chain.NewCoin("ugnot", sendUgnot)}
			testing.IssueCoins(daoAddr, coins)
		}
		ctx := testing.GetContext()
		ctx.Time = time.Unix(ts, 0)
		ctx.OriginCaller = caller
		ctx.CurrentRealm = testing.NewUserRealm(caller)
		ctx.OriginSend = coins
		testing.SetContext(ctx)
	}

	// 1. Add 2nd council member with quorum=2 and fund DAO treasury with 5 GNOT.
	setCtx(founder, 0, t0)
	AddMember(cross(cur), member2, 2)
	setCtx(founder, 5_000_000, t0)
	FundTreasury(cross(cur))
	if bal := TreasuryBalance(); bal < 5_000_000 {
		t.Fatalf("expected treasury >= 5000000, got %d", bal)
	}

	// 2. Founder proposes a 2 GNOT, 1000s stream with 600s cancel window.
	setCtx(founder, 0, t0)
	pid := ProposeStream(cross(cur), contrib, 2_000_000, 1000, true, 600, "DAO Security Researcher Grant")

	// 3. Member 2 votes -> quorum 2/2 reached -> ExecuteProposal opens real stream on Flowrail!
	setCtx(member2, 0, t0)
	Vote(cross(cur), pid)
	streamID := ExecuteProposal(cross(cur), pid)
	if streamID == 0 {
		t.Fatalf("expected non-zero flowrail stream ID")
	}

	st := flowrail.GetStream(streamID)
	if st.Sender != daoAddr || st.Recipient != contrib || st.Spec.Deposit != 2_000_000 {
		t.Fatalf("unexpected cross-realm stream state: %+v", st)
	}

	// 4. Advance 400s (40% = 800k vested) -> Single member MUST NOT unilaterally cancel!
	setCtx(founder, 0, t0+400)
	if r := revive(func() { CancelDAOStream(cross(cur), pid) }); r == nil {
		t.Fatalf("HIGH: single member bypassed quorum via CancelDAOStream!")
	}
	// Quorum-gated ProposeCancelStream -> VoteCancelProposal -> ExecuteCancelProposal!
	canID := ProposeCancelStream(cross(cur), pid, "Reallocate grant budget")
	if r := revive(func() { ExecuteCancelProposal(cross(cur), canID) }); r == nil {
		t.Fatalf("cancel proposal executed without reaching quorum!")
	}
	setCtx(member2, 0, t0+400)
	VoteCancelProposal(cross(cur), canID)
	claimable, refunded := ExecuteCancelProposal(cross(cur), canID)
	if claimable != 800_000 || refunded != 1_200_000 {
		t.Fatalf("expected claimable=800000 refunded=1200000, got %d / %d", claimable, refunded)
	}
	if ok, msg := flowrail.AuditStreamSum("ugnot"); !ok {
		t.Fatalf("flowrail conservation invariant failed after cross-realm DAO cancel: %s", msg)
	}

	rendered := Render("")
	if !strings.Contains(rendered, "FlowDAO") || !strings.Contains(rendered, "Executed") {
		t.Fatalf("unexpected DAO render:\n%s", rendered)
	}
	jsonState := GetDAOStateJSON()
	if !strings.Contains(jsonState, `"treasuryBalanceUgnot"`) || !strings.Contains(jsonState, `"proposals"`) {
		t.Fatalf("unexpected DAO JSON state: %s", jsonState)
	}
}

func TestCrossRealmGRC20DAOStreaming(cur realm, t *testing.T) {
	founder := testutils.TestAddress("dao_grc20_founder")
	contrib := testutils.TestAddress("dao_grc20_contrib")

	members.Set(founder.String(), true)
	memberCount = 1
	quorum = 1

	t0 := int64(800_000)
	setUser := func(caller address, ts int64) {
		ctx := testing.GetContext()
		ctx.Time = time.Unix(ts, 0)
		ctx.OriginCaller = caller
		ctx.CurrentRealm = testing.NewUserRealm(caller)
		ctx.OriginSend = nil
		testing.SetContext(ctx)
	}

	// 1. Founder mints 5,000 FUSD and funds the FlowDAO multi-asset treasury
	setUser(founder, t0)
	flowusd.Faucet(cross(cur), 5_000_000_000)
	flowusd.Transfer(cross(cur), TreasuryAddress(), 5_000_000_000)

	fusdKey := "gno.land/r/flowrail/flowusd.FUSD"
	if bal := TreasuryGRC20Balance(fusdKey); bal < 5_000_000_000 {
		t.Fatalf("expected DAO FUSD balance >= 5000000000, got %d", bal)
	}

	// 2. Propose & Execute a 3,000 FUSD cross-realm contributor stream!
	pid := ProposeGRC20Stream(cross(cur), fusdKey, contrib, 3_000_000_000, 1000, true, 500, "DAO Stablecoin Payroll")
	streamID := ExecuteProposal(cross(cur), pid)
	st := flowrail.GetStream(streamID)
	if st.Sender != daoAddr || st.Recipient != contrib || st.Symbol != "FUSD" || st.Spec.Deposit != 3_000_000_000 {
		t.Fatalf("unexpected GRC20 DAO stream: %+v", st)
	}

	// 3. Advance 500s -> contributor withdraws 1,500 FUSD directly from Flowrail
	setUser(contrib, t0+500)
	got := flowrail.WithdrawMax(cross(cur), streamID)
	if got != 1_500_000_000 {
		t.Fatalf("expected 1500000000 FUSD withdrawn, got %d", got)
	}
	if ok, msg := flowrail.VerifyAccounting(fusdKey); !ok {
		t.Fatalf("FUSD accounting failed: %s", msg)
	}
}

func TestSingleMemberCannotHijackQuorum(cur realm, t *testing.T) {
	founder := testutils.TestAddress("hijack_founder")
	member2 := testutils.TestAddress("hijack_member2")
	member3 := testutils.TestAddress("hijack_member3")
	sybil := testutils.TestAddress("hijack_sybil")

	// Reset DAO state to single founder bootstrap
	members = avl.NewTree()
	members.Set(founder.String(), true)
	memberCount = 1
	quorum = 1

	t0 := int64(950_000)
	setUser := func(caller address, ts int64) {
		ctx := testing.GetContext()
		ctx.Time = time.Unix(ts, 0)
		ctx.OriginCaller = caller
		ctx.CurrentRealm = testing.NewUserRealm(caller)
		ctx.OriginSend = nil
		testing.SetContext(ctx)
	}

	// Bootstrap 2nd member & raise quorum to 2
	setUser(founder, t0)
	AddMember(cross(cur), member2, 2)

	// CRITICAL #1 Regression: Single rogue member MUST NOT be able to call AddMember to lower quorum or add sybil!
	setUser(member2, t0+10)
	if r := revive(func() { AddMember(cross(cur), sybil, 1) }); r == nil {
		t.Fatalf("CRITICAL: single member bypassed quorum via AddMember!")
	}

	// Single member proposes adding member3 -> cannot execute with only 1/2 votes!
	cfgID := ProposeMemberChange(cross(cur), member3, true, 2, "Add 3rd council member")
	if r := revive(func() { ExecuteConfigProposal(cross(cur), cfgID) }); r == nil {
		t.Fatalf("config proposal executed without reaching quorum!")
	}

	// Founder votes -> reaches 2/2 quorum -> executes cleanly!
	setUser(founder, t0+20)
	VoteConfigProposal(cross(cur), cfgID)
	ExecuteConfigProposal(cross(cur), cfgID)
	if memberCount != 3 || quorum != 2 {
		t.Fatalf("expected memberCount=3 quorum=2 after config proposal, got %d/%d", memberCount, quorum)
	}

	// HIGH #3B Regression: Expelled ex-member's prior vote MUST NOT count toward quorum!
	contrib := testutils.TestAddress("hijack_contrib")
	setUser(founder, t0+30)
	propID := ProposeStream(cross(cur), contrib, 100_000, 1000, true, 0, "Pending Grant")
	setUser(member2, t0+35)
	Vote(cross(cur), propID) // now 2 votes (founder + member2), NOT executed yet

	// Founder + member3 expel compromised member2 via ConfigProposal
	setUser(founder, t0+40)
	expelID := ProposeMemberChange(cross(cur), member2, false, 2, "Expel compromised member2")
	setUser(member3, t0+45)
	VoteConfigProposal(cross(cur), expelID)
	ExecuteConfigProposal(cross(cur), expelID)

	// Now ONLY founder's vote is active (1 < quorum 2) -> ExecuteProposal MUST PANIC!
	setUser(founder, t0+50)
	if r := revive(func() { ExecuteProposal(cross(cur), propID) }); r == nil {
		t.Fatalf("HIGH: expelled ex-member's phantom vote allowed ExecuteProposal!")
	}
}

func TestCrossRealmTypedGoStreamReceiverHook(cur realm, t *testing.T) {
	founder := testutils.TestAddress("hook_dao_founder")
	patron := testutils.TestAddress("hook_dao_patron")
	cranker := testutils.TestAddress("hook_dao_cranker")

	members = avl.NewTree()
	members.Set(founder.String(), true)
	memberCount = 1
	quorum = 1
	streamedInCount = 0
	streamedInTotal = 0
	lastHookStream = 0
	reenterBlocked = false

	t0 := int64(1_796_000_000)
	setUser := func(caller address, sendUgnot int64, ts int64) {
		var coins chain.Coins
		if sendUgnot > 0 {
			coins = chain.Coins{chain.NewCoin("ugnot", sendUgnot)}
			testing.IssueCoins(flowrail.RealmAddress(), coins)
		}
		ctx := testing.GetContext()
		ctx.Time = time.Unix(ts, 0)
		ctx.OriginCaller = caller
		ctx.CurrentRealm = testing.NewUserRealm(caller)
		ctx.OriginSend = coins
		testing.SetContext(ctx)
	}

	// 1. FlowDAO registers its strongly-typed Go StreamReceiver hook on Flowrail!
	setUser(founder, 0, t0)
	EnableRevenueHook(cross(cur))
	if !flowrail.HasReceiverHook(TreasuryAddress()) {
		t.Fatalf("expected FlowDAO treasury to have registered StreamReceiver hook")
	}

	// 2. External patron opens a 2 GNOT protocol revenue stream directly into FlowDAO's treasury!
	setUser(patron, 2_000_000, t0)
	sid := flowrail.CreateLinear(cross(cur), TreasuryAddress(), flowrail.NativeDenom, 2_000_000, t0, t0+1000, true, false, true, "Protocol Fee Revenue -> FlowDAO")

	// 3. Advance 50% (1 GNOT vested). Any permissionless cranker calls WithdrawFor(sid) ->
	//    1 GNOT lands in FlowDAO treasury AND FlowDAO's OnStreamWithdraw hook executes atomically
	//    while Flowrail's reentrancyLock blocks reentrant calls!
	balBefore := TreasuryBalance()
	setUser(cranker, 0, t0+500)
	paid := flowrail.WithdrawFor(cross(cur), sid)
	balAfter := TreasuryBalance()
	cnt, tot, lastID := StreamedRevenueStats()
	if paid != 1_000_000 || balAfter-balBefore != 1_000_000 || cnt != 1 || tot != 1_000_000 || lastID != sid {
		t.Fatalf("unexpected cross-realm hook settlement: paid=%d balDelta=%d cnt=%d tot=%d lastID=%d", paid, balAfter-balBefore, cnt, tot, lastID)
	}
	if !reenterBlocked {
		t.Fatalf("SECURITY: reentrant WithdrawFor inside cross-realm StreamReceiver hook was NOT blocked!")
	}

	// 4. Unregister cleanly
	setUser(founder, 0, t0+600)
	DisableRevenueHook(cross(cur))
	if flowrail.HasReceiverHook(TreasuryAddress()) {
		t.Fatalf("expected StreamReceiver hook removed after DisableRevenueHook")
	}
}

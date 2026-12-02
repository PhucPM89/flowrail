package flowdao

import (
	"chain"
	"strings"
	"testing"
	"time"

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

	// 4. Advance 400s (40% = 800k vested) -> DAO cancels within 600s window -> 1.2M refunded to DAO, 800k pull-claimable by contrib!
	setCtx(founder, 0, t0+400)
	claimable, refunded := CancelDAOStream(cross(cur), pid)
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

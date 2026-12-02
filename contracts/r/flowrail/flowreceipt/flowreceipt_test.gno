package flowreceipt

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/r/flowrail/flowrail"
)

func TestGRC721StreamReceiptLifecycle(cur realm, t *testing.T) {
	sender := testutils.TestAddress("rec_sender")
	alice := testutils.TestAddress("rec_alice")
	bob := testutils.TestAddress("rec_bob")
	attacker := testutils.TestAddress("rec_attacker")

	t0 := int64(900_000)
	setUser := func(caller address, sendUgnot int64, ts int64) {
		var cs chain.Coins
		if sendUgnot > 0 {
			cs = chain.Coins{chain.NewCoin("ugnot", sendUgnot)}
			testing.IssueCoins(flowrail.RealmAddress(), cs)
		}
		ctx := testing.GetContext()
		ctx.Time = time.Unix(ts, 0)
		ctx.OriginCaller = caller
		ctx.CurrentRealm = testing.NewUserRealm(caller)
		ctx.OriginSend = cs
		testing.SetContext(ctx)
	}

	// 1. Sender opens an Irrevocable 4 GNOT linear stream to Alice over 1000s.
	setUser(sender, 4_000_000, t0)
	sid := flowrail.CreateLinear(cross(cur), alice, flowrail.NativeDenom, 4_000_000, t0, t0+1000, false, false, true, "Irrevocable Vesting for NFT Wrap")

	// 2. Alice approves VaultAddress() as operator. Attacker CANNOT hijack Wrap(sid)!
	setUser(alice, 0, t0+100)
	flowrail.ApproveOperator(cross(cur), sid, VaultAddress())

	setUser(attacker, 0, t0+100)
	if r := revive(func() { Wrap(cross(cur), sid) }); r == nil {
		t.Fatalf("expected attacker hijack Wrap(sid) to panic")
	}

	// 3. Alice executes 1-tx atomic Wrap(sid) -> pulls custody & mints FLOWREC #sid to Alice.
	setUser(alice, 0, t0+100)
	tid := Wrap(cross(cur), sid)
	if OwnerOf(tid) != alice || BalanceOf(alice) != 1 || TotalSupply() != 1 {
		t.Fatalf("unexpected NFT ownership after wrap: owner=%s supply=%d", OwnerOf(tid), TotalSupply())
	}
	if !IsCollateralGrade(sid) {
		t.Fatalf("expected irrevocable active stream to be AAA collateral grade")
	}
	// Verify deterministic on-chain NPV cashflow bond pricing on AAA Receipt NFT
	qNpv := EstimateCollateralNPV(sid, 1000)
	if qNpv.RemainingLocked != 4_000_000 || qNpv.TotalNPV <= 0 || qNpv.TotalNPV > 4_000_000 {
		t.Fatalf("unexpected AAA receipt NPV quote: %+v", qNpv)
	}
	if npvJSON := EstimateCollateralNPVJSON(sid, 1000); !strings.Contains(npvJSON, `"collateralGrade":true`) || !strings.Contains(npvJSON, `"totalNpv"`) {
		t.Fatalf("unexpected NPV JSON: %s", npvJSON)
	}

	// 4. Alice transfers GRC721 Receipt NFT #sid to Bob (marketplace sale or lending collateral).
	setUser(alice, 0, t0+250)
	TransferFrom(cross(cur), alice, bob, tid)
	if OwnerOf(tid) != bob || BalanceOf(alice) != 0 || BalanceOf(bob) != 1 {
		t.Fatalf("GRC721 transfer failed: owner=%s", OwnerOf(tid))
	}

	// 5. CRITICAL #1 Regression: Permissionless flowrail.WithdrawFor(sid) MUST PANIC while wrapped
	//    so nobody can trap NFT holder funds inside vaultAddr!
	setUser(attacker, 0, t0+500)
	if r := revive(func() { flowrail.WithdrawFor(cross(cur), sid) }); r == nil {
		t.Fatalf("CRITICAL: WithdrawFor succeeded on vault-custodied stream and trapped funds!")
	}

	// Advance to t0+500 (50% = 2 GNOT vested). Permissionless ClaimToOwner routes 2 GNOT directly to Bob!
	bobBefore := banker.NewReadonlyBanker().GetCoin(bob, "ugnot")
	setUser(sender, 0, t0+500)
	claimed := ClaimToOwner(cross(cur), sid)
	bobAfter := banker.NewReadonlyBanker().GetCoin(bob, "ugnot")
	if claimed != 2_000_000 || bobAfter-bobBefore != 2_000_000 {
		t.Fatalf("expected 2000000 claimed directly to NFT owner Bob, got claimed=%d delta=%d", claimed, bobAfter-bobBefore)
	}

	// 6. Render receipt vault markdown with AAA IRREVOCABLE badge & clickable stream link
	md := Render("")
	if !strings.Contains(md, "FLOWREC") || !strings.Contains(md, "AAA IRREVOCABLE") {
		t.Fatalf("unexpected receipt render:\n%s", md)
	}

	// 7. Bob unwraps the active GRC721 Receipt NFT -> settles accrued + burns NFT + returns direct stream to Bob!
	setUser(bob, 0, t0+600)
	UnwrapStream(cross(cur), sid)
	if TotalSupply() != 0 || BalanceOf(bob) != 0 {
		t.Fatalf("expected NFT burned after unwrap, supply=%d", TotalSupply())
	}
	if s := flowrail.GetStream(sid); s.Recipient != bob {
		t.Fatalf("expected direct Flowrail recipient = Bob after unwrap, got %s", s.Recipient)
	}

	// 8. Regression test for Zombie NFT fix: wrap a cancelable stream, sender cancels it mid-flight,
	//    and NFT owner unwraps -> settles Pull-Safe vested funds AND cleanly burns NFT (zero zombie NFT)!
	setUser(sender, 2_000_000, t0+1000)
	sid2 := flowrail.CreateLinear(cross(cur), alice, flowrail.NativeDenom, 2_000_000, t0+1000, t0+2000, true, false, true, "Cancelable Wrap Test")
	setUser(alice, 0, t0+1000)
	flowrail.ApproveOperator(cross(cur), sid2, VaultAddress())
	tid2 := Wrap(cross(cur), sid2)

	// Cancel at 50% (1 GNOT vested stays pull-safe in custody, 1 GNOT refunded to sender)
	setUser(sender, 0, t0+1500)
	flowrail.Cancel(cross(cur), sid2)

	aliceBefore := banker.NewReadonlyBanker().GetCoin(alice, "ugnot")
	setUser(alice, 0, t0+1600)
	UnwrapStream(cross(cur), sid2)
	aliceAfter := banker.NewReadonlyBanker().GetCoin(alice, "ugnot")
	if aliceAfter-aliceBefore != 1_000_000 {
		t.Fatalf("expected 1000000 Pull-Safe vested settled on unwrap of canceled stream, got %d", aliceAfter-aliceBefore)
	}
	if TotalSupply() != 0 {
		t.Fatalf("zombie NFT left behind after unwrapping canceled stream: supply=%d", TotalSupply())
	}
	_ = tid2

	// 9. CRITICAL #2 Regression: IsCollateralGrade MUST reject Pausable streams, Unapproved Milestone Tranches,
	//    and Unwrapped streams!
	// 9a) Unwrapped stream cannot be collateral grade
	if IsCollateralGrade(sid) {
		t.Fatalf("unwrapped stream must NOT be collateral grade")
	}
	// 9b) Irrevocable BUT Pausable stream (infinite-freeze rug) MUST NOT be collateral grade!
	setUser(sender, 2_000_000, t0+2000)
	sidPausable := flowrail.CreateLinear(cross(cur), alice, flowrail.NativeDenom, 2_000_000, t0+2000, t0+3000, false, true, true, "Pausable Trap")
	setUser(alice, 0, t0+2000)
	flowrail.ApproveOperator(cross(cur), sidPausable, VaultAddress())
	Wrap(cross(cur), sidPausable)
	if IsCollateralGrade(sidPausable) {
		t.Fatalf("CRITICAL: Pausable stream falsely marked AAA collateral grade!")
	}
	if qBad := EstimateCollateralNPV(sidPausable, 1000); qBad.TotalNPV != 0 {
		t.Fatalf("non-AAA pausable stream must return 0 collateral NPV, got %+v", qBad)
	}
	// 9c) Irrevocable CurveTranche with unapproved gated milestone MUST NOT be collateral grade until approved!
	setUser(sender, 2_000_000, t0+2000)
	sidTranche := flowrail.CreateTranche(cross(cur), alice, flowrail.NativeDenom, t0+2000, t0+3000, "902500,903000", "1000000,1000000", "0,1", false, true, "Gated Tranche Trap")
	setUser(alice, 0, t0+2000)
	flowrail.ApproveOperator(cross(cur), sidTranche, VaultAddress())
	Wrap(cross(cur), sidTranche)
	if IsCollateralGrade(sidTranche) {
		t.Fatalf("CRITICAL: Unapproved milestone tranche falsely marked AAA collateral grade!")
	}
	setUser(sender, 0, t0+2000)
	flowrail.ApproveMilestone(cross(cur), sidTranche, 1)
	if !IsCollateralGrade(sidTranche) {
		t.Fatalf("expected fully approved irrevocable tranche stream to become AAA collateral grade")
	}
}

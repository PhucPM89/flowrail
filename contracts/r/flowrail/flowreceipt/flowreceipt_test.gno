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

	// 2. Alice registers wrap intent (anti-frontrun), transfers stream to receipt vault, and finalizes wrap!
	setUser(alice, 0, t0+100)
	RegisterWrapIntent(cross(cur), sid)
	flowrail.TransferStream(cross(cur), sid, VaultAddress())
	tid := FinalizeWrap(cross(cur), sid)

	if OwnerOf(tid) != alice || BalanceOf(alice) != 1 || TotalSupply() != 1 {
		t.Fatalf("unexpected NFT ownership after wrap: owner=%s supply=%d", OwnerOf(tid), TotalSupply())
	}
	if !IsCollateralGrade(sid) {
		t.Fatalf("expected irrevocable active stream to be AAA collateral grade")
	}

	// 3. Alice transfers GRC721 Receipt NFT #sid to Bob (e.g. marketplace sale or DeFi lending vault).
	setUser(alice, 0, t0+250)
	TransferFrom(cross(cur), alice, bob, tid)
	if OwnerOf(tid) != bob || BalanceOf(alice) != 0 || BalanceOf(bob) != 1 {
		t.Fatalf("GRC721 transfer failed: owner=%s", OwnerOf(tid))
	}

	// 4. Advance to t0+500 (50% = 2 GNOT vested). Permissionless ClaimToOwner routes 2 GNOT directly to Bob!
	bobBefore := banker.NewReadonlyBanker().GetCoin(bob, "ugnot")
	setUser(sender, 0, t0+500) // even a 3rd party cranker can call ClaimToOwner
	claimed := ClaimToOwner(cross(cur), sid)
	bobAfter := banker.NewReadonlyBanker().GetCoin(bob, "ugnot")
	if claimed != 2_000_000 || bobAfter-bobBefore != 2_000_000 {
		t.Fatalf("expected 2000000 claimed directly to NFT owner Bob, got claimed=%d delta=%d", claimed, bobAfter-bobBefore)
	}

	// 5. Render receipt vault markdown with AAA IRREVOCABLE badge
	md := Render("")
	if !strings.Contains(md, "FLOWREC") || !strings.Contains(md, "AAA IRREVOCABLE") {
		t.Fatalf("unexpected receipt render:\n%s", md)
	}

	// 6. Bob unwraps the GRC721 Receipt NFT -> NFT is burned and Bob becomes direct Flowrail stream recipient!
	setUser(bob, 0, t0+600)
	UnwrapStream(cross(cur), sid)
	if TotalSupply() != 0 || BalanceOf(bob) != 0 {
		t.Fatalf("expected NFT burned after unwrap, supply=%d", TotalSupply())
	}
	if s := flowrail.GetStream(sid); s.Recipient != bob {
		t.Fatalf("expected direct Flowrail recipient = Bob after unwrap, got %s", s.Recipient)
	}
}

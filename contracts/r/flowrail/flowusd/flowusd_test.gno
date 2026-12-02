package flowusd

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/r/nt/grc20reg/v0"
)

func TestFaucetAndTransfer(cur realm, t *testing.T) {
	alice := testutils.TestAddress("alice")
	bob := testutils.TestAddress("bob")

	testing.SetRealm(testing.NewUserRealm(alice))
	Faucet(cross(cur), 5_000_000)

	if got := BalanceOf(alice); got != 5_000_000 {
		t.Fatalf("expected alice balance 5000000, got %d", got)
	}
	if tok := grc20reg.Get(TokenKey()); tok == nil {
		t.Fatalf("expected token registered at %s", TokenKey())
	}

	Transfer(cross(cur), bob, 1_500_000)
	if got := BalanceOf(bob); got != 1_500_000 {
		t.Fatalf("expected bob balance 1500000, got %d", got)
	}
	if got := BalanceOf(alice); got != 3_500_000 {
		t.Fatalf("expected alice balance 3500000, got %d", got)
	}

	rendered := Render("")
	if !strings.Contains(rendered, "FlowUSD") || !strings.Contains(rendered, "Faucet") {
		t.Fatalf("unexpected render output: %s", rendered)
	}
}

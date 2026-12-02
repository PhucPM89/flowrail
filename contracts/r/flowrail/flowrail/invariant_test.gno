package flowrail

import (
	"chain/banker"
	"testing"

	"gno.land/p/nt/testutils/v0"
)

// TestConservationOfFundsInvariant exercises a complex multi-actor sequence of
// Linear, Cliff, Exponential, Tranche, Batch, Pause/Resume, TopUp, Partial
// Withdraw, Split (including nested child splits), Transfer, and Cancel
// operations, verifying after EVERY state transition that:
//
//  1. ActiveLocked == TotalDeposited - TotalWithdrawn - TotalRefunded
//  2. ActiveLocked == Sum(stream.RemainingLocked() for all streams)
//  3. LiveCustodyBalance >= ActiveLocked (zero insolvency, zero dust leak)
//  4. Total coins paid out to actors + remaining realm custody == total coins sent in.
func TestConservationOfFundsInvariant(cur realm, t *testing.T) {
	resetState()

	senderA := testutils.TestAddress("inv_sender_a")
	senderB := testutils.TestAddress("inv_sender_b")
	rec1 := testutils.TestAddress("inv_rec_1")
	rec2 := testutils.TestAddress("inv_rec_2")
	rec3 := testutils.TestAddress("inv_rec_3")
	rec4 := testutils.TestAddress("inv_rec_4")

	ro := banker.NewReadonlyBanker()
	baseRealmBal := ro.GetCoin(realmAddr, "ugnot")
	var totalSentIn int64

	checkAllInvariants := func(step string) {
		t.Helper()
		ok, msg := AuditStreamSum("ugnot")
		if !ok {
			t.Fatalf("[%s] AuditStreamSum failed: %s", step, msg)
		}
		sumActors := ro.GetCoin(senderA, "ugnot") +
			ro.GetCoin(senderB, "ugnot") +
			ro.GetCoin(rec1, "ugnot") +
			ro.GetCoin(rec2, "ugnot") +
			ro.GetCoin(rec3, "ugnot") +
			ro.GetCoin(rec4, "ugnot") +
			(ro.GetCoin(realmAddr, "ugnot") - baseRealmBal)
		if sumActors != totalSentIn {
			t.Fatalf("[%s] global coin conservation broken: got %d != %d", step, sumActors, totalSentIn)
		}
	}

	setTime(100_000)

	// 1. Sender A creates Linear, Cliff, Exponential, and Tranche streams (prime amounts to stress rounding!).
	totalSentIn += 7_777_777
	simulateUserSend(senderA, 7_777_777)
	sLin := CreateLinear(cross(cur), rec1, "ugnot", 7_777_777, 100_000, 100_997, true, true, true, "prime linear")
	checkAllInvariants("create linear")

	totalSentIn += 3_333_331
	simulateUserSend(senderA, 3_333_331)
	sCliff := CreateCliff(cross(cur), rec2, "ugnot", 3_333_331, 100_000, 100_313, 0, 101_009, true, true, true, "prime cliff")
	checkAllInvariants("create cliff")

	totalSentIn += 5_555_557
	simulateUserSend(senderA, 5_555_557)
	sExp := CreateExponential(cross(cur), rec3, "ugnot", 5_555_557, 100_000, 101_000, 3, true, true, true, "cubic exp")
	checkAllInvariants("create exp")

	totalSentIn += 4_000_003
	simulateUserSend(senderA, 4_000_003)
	sTranche := CreateTranche(cross(cur), rec1, "ugnot", 100_000, 102_000, "100400,101200,102000", "1000001,1000001,2000001", "0,1,1", true, true, "tranches")
	checkAllInvariants("create tranche")

	// 2. Sender B runs a BatchCreateLinear payroll with intentional overpayment (tests excess refund).
	totalSentIn += 9_999_999
	simulateUserSend(senderB, 9_999_999)
	BatchCreateLinear(cross(cur), rec1.String()+","+rec2.String()+","+rec3.String(), "1234567,2345678,3456789", "ugnot", 100_000, 100_777, true, true, true, "batch")
	checkAllInvariants("batch create with excess refund")

	// 3. Advance time, partial withdraw, nested 2-level split!
	setTime(100_333)
	simulateUserSend(rec1, 0)
	Withdraw(cross(cur), sLin, 111_111)
	checkAllInvariants("partial withdraw linear")

	// Split sLin (33.33% to rec4), then rec4 splits 50% of their child to rec2!
	keep1, child1 := SplitStream(cross(cur), sLin, rec4, 3333)
	checkAllInvariants("first split")

	setTime(100_555)
	simulateUserSend(rec4, 0)
	keep2, child2 := SplitStream(cross(cur), child1, rec2, 5000)
	checkAllInvariants("nested second-level split")

	// 4. Sender A pauses sCliff, approves tranche milestone 1, cancels sExp mid-flight.
	simulateUserSend(senderA, 0)
	Pause(cross(cur), sCliff)
	ApproveMilestone(cross(cur), sTranche, 1)
	Cancel(cross(cur), sExp)
	checkAllInvariants("pause + approve + cancel exp")

	// 5. Advance time, resume sCliff, TopUp keep1, cancel nested child2.
	setTime(100_777)
	simulateUserSend(senderA, 0)
	Resume(cross(cur), sCliff)
	totalSentIn += 2_222_222
	simulateUserSend(senderA, 2_222_222)
	TopUp(cross(cur), keep1, 2_222_222)
	simulateUserSend(senderA, 0)
	Cancel(cross(cur), child2)
	checkAllInvariants("resume + topup + cancel nested child")

	// 6. Fast-forward past all end times; approve remaining milestone; drain every stream.
	setTime(200_000)
	simulateUserSend(senderA, 0)
	ApproveMilestone(cross(cur), sTranche, 2)
	checkAllInvariants("approve final milestone")

	for id := uint64(1); id <= StreamCount(); id++ {
		st := GetStream(id)
		if st.WithdrawableAt(200_000) > 0 {
			simulateUserSend(st.Recipient, 0)
			WithdrawMax(cross(cur), id)
			checkAllInvariants("drain stream")
		}
	}

	// Verify final locked balance is strictly 0 (not a single ugnot trapped as dust!).
	a := getAudit("ugnot")
	if a.ActiveLocked != 0 {
		t.Fatalf("expected 0 locked after draining all streams (keep2=%d), got %d", keep2, a.ActiveLocked)
	}
	checkAllInvariants("final zero-dust check")
}

package flowrail

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
)

func TestSlopeDeltaDailyEmissionAndPaginatedCalendar(cur realm, t *testing.T) {
	resetState()

	sender := testutils.TestAddress("p2_sender")
	recipA := testutils.TestAddress("p2_recipa")
	recipB := testutils.TestAddress("p2_recipb")

	// Align cleanly to an exact UTC day boundary so day offsets are deterministic.
	today := int64(20_000)
	t0 := today * SecondsPerDay
	setTime(t0)

	// 1) Create 5-day Linear stream (10 GNOT -> exact 2 GNOT/day emitted across days 0..4!)
	simulateUserSend(sender, 10_000_000)
	id1 := CreateLinear(cross(cur), recipA, NativeDenom, 10_000_000, t0, t0+5*SecondsPerDay, true, true, true, "Slope-Delta Linear")

	// Verify true daily continuous emission: day 0..4 each emit 2,000,000 ugnot (NOT 0,0,0,0,10M!)
	sched := GetDailyUnlockSchedule(NativeDenom, today, 10)
	if len(sched) != 5 {
		t.Fatalf("expected 5 daily emission buckets for 5-day linear stream, got %d: %+v", len(sched), sched)
	}
	for i, e := range sched {
		if e.Day != today+int64(i) || e.Amount != 2_000_000 {
			t.Fatalf("day %d: expected 2000000 daily emission, got day=%d amt=%d", i, e.Day, e.Amount)
		}
	}

	// HIGH #2 Regression Check: Advance to day+2, withdraw 4 GNOT (days 0..1 consumed from LEFT).
	// Querying forward from today+2 MUST still show exact 2,000,000/day on days 2, 3, 4 (sum=6M, 0 leaked into past days 0..1)!
	setTime(t0 + 2*SecondsPerDay)
	simulateUserSend(recipA, 0)
	if w := WithdrawMax(cross(cur), id1); w != 4_000_000 {
		t.Fatalf("expected 4000000 withdrawn at day+2, got %d", w)
	}
	futureSched := GetDailyUnlockSchedule(NativeDenom, today+2, 10)
	if len(futureSched) != 3 {
		t.Fatalf("expected 3 remaining future days (day+2..4), got %d: %+v", len(futureSched), futureSched)
	}
	for i, e := range futureSched {
		if e.Day != today+2+int64(i) || e.Amount != 2_000_000 {
			t.Fatalf("future day %d: expected exact 2000000/day, got day=%d amt=%d", i, e.Day, e.Amount)
		}
	}
	// Reset time to t0 for the remaining multi-stream checks below
	setTime(t0)

	// 2) Create Out-of-Order Tranche stream: Tranche #0 on day+1 (3 GNOT, approval-gated),
	//    Tranche #1 on day+2 (7 GNOT, auto-unlocked).
	simulateUserSend(sender, 10_000_000)
	t1 := t0 + 1*SecondsPerDay
	t2 := t0 + 2*SecondsPerDay
	id2 := CreateTranche(
		cross(cur), recipB, NativeDenom, t0, t2,
		strconv.FormatInt(t1, 10)+","+strconv.FormatInt(t2, 10),
		"3000000,7000000", "true,false", true, true, "Out-of-Order Tranche",
	)

	// Advance to day+2: Tranche #1 (7 GNOT) unlocks & is withdrawn while Tranche #0 (3 GNOT, day+1) stays locked!
	setTime(t0 + 2*SecondsPerDay)
	simulateUserSend(recipB, 0)
	gotTr := WithdrawMax(cross(cur), id2)
	if gotTr != 7_000_000 {
		t.Fatalf("expected 7000000 withdrawn from auto-unlocked tranche 1, got %d", gotTr)
	}
	// Verify Tranche #0's 3 GNOT stays accurately pinned on day+1 (NOT misattributed to day+2!)
	if d1Disc := getDiscreteMass(NativeDenom, today+1); d1Disc != 3_000_000 {
		t.Fatalf("expected unapproved tranche #0 (3000000) to stay on day+1, got %d", d1Disc)
	}
	if d2Disc := getDiscreteMass(NativeDenom, today+2); d2Disc != 0 {
		t.Fatalf("expected withdrawn tranche #1 to have 0 mass on day+2, got %d", d2Disc)
	}

	sumBuckets := func() int64 {
		entries := GetDailyUnlockSchedule(NativeDenom, today, 30)
		var total int64
		for _, e := range entries {
			total += e.Amount
		}
		return total
	}

	// 3) TopUp id1 (+2 GNOT), Split id1, Pull-Safe Cancel child -> daily emission sum ALWAYS equals ActiveLocked!
	simulateUserSend(sender, 2_000_000)
	TopUp(cross(cur), id1, 2_000_000)
	audit := getAudit(NativeDenom)
	if got := sumBuckets(); got != audit.ActiveLocked {
		t.Fatalf("slope-delta + discrete sum %d != ActiveLocked %d after TopUp", got, audit.ActiveLocked)
	}

	simulateUserSend(recipA, 0)
	_, childID := SplitStream(cross(cur), id1, recipB, 4000)
	if got := sumBuckets(); got != audit.ActiveLocked {
		t.Fatalf("slope-delta + discrete sum %d != ActiveLocked %d after Split", got, audit.ActiveLocked)
	}

	simulateUserSend(sender, 0)
	Cancel(cross(cur), childID)
	if got := sumBuckets(); got != audit.ActiveLocked {
		t.Fatalf("slope-delta + discrete sum %d != ActiveLocked %d after Pull-Safe Cancel", got, audit.ActiveLocked)
	}

	// 4) Paginated UnlockCalendarPage (page size 1) must exactly equal full GetUnlockCalendar
	full := GetUnlockCalendar(NativeDenom)
	var pagedTotal, pagedClaim, paged24, paged7, paged30, paged90, pagedBeyond int64
	off := 0
	for {
		p, nextOff, done := GetUnlockCalendarPage(NativeDenom, off, 1)
		pagedTotal += p.TotalLocked
		pagedClaim += p.ClaimableNow
		paged24 += p.Next24h
		paged7 += p.Next7d
		paged30 += p.Next30d
		paged90 += p.Next90d
		pagedBeyond += p.Beyond90d
		off = nextOff
		if done {
			break
		}
	}
	if pagedTotal != full.TotalLocked || pagedClaim != full.ClaimableNow || paged24 != full.Next24h ||
		paged7 != full.Next7d || paged30 != full.Next30d || paged90 != full.Next90d || pagedBeyond != full.Beyond90d {
		t.Fatalf("paginated calendar mismatch: pagedTotal=%d vs full=%d", pagedTotal, full.TotalLocked)
	}
	if j := GetDailyUnlockScheduleJSON(NativeDenom, today, 15); !strings.Contains(j, `"buckets"`) {
		t.Fatalf("unexpected daily schedule JSON: %s", j)
	}
}

func TestImmutableMOfNMilestoneCommitteeAndOperatorTransfer(cur realm, t *testing.T) {
	resetState()

	sender := testutils.TestAddress("comm_sender")
	recip := testutils.TestAddress("comm_recip")
	m1 := testutils.TestAddress("comm_m1")
	m2 := testutils.TestAddress("comm_m2")
	m3 := testutils.TestAddress("comm_m3")
	outsider := testutils.TestAddress("comm_outsider")
	operator := testutils.TestAddress("comm_operator")
	buyer := testutils.TestAddress("comm_buyer")

	t0 := int64(1_700_000_000)
	setTime(t0)

	simulateUserSend(sender, 5_000_000)
	id := CreateTranche(
		cross(cur), recip, NativeDenom, t0-100, t0+1000,
		strconv.FormatInt(t0-50, 10)+","+strconv.FormatInt(t0+500, 10),
		"2000000,3000000", "true,true", true, true, "Committee Grant",
	)

	// Configure immutable 2-of-3 Milestone Committee
	simulateUserSend(sender, 0)
	SetMilestoneCommittee(cross(cur), id, m1.String()+","+m2.String()+","+m3.String(), 2)

	// HIGH #2 Regression Check: Sender MUST NOT be able to overwrite or rug-pull the committee!
	assertPanics(t, "committee rug-pull overwrite", func() {
		SetMilestoneCommittee(cross(cur), id, sender.String(), 1)
	})

	// Outsider must be rejected
	simulateUserSend(outsider, 0)
	assertPanics(t, "outsider committee vote", func() {
		ApproveMilestone(cross(cur), id, 0)
	})

	// 1st committee vote (m1): still below threshold 2 -> NOT unlocked yet
	simulateUserSend(m1, 0)
	ApproveMilestone(cross(cur), id, 0)
	if s := GetStream(id); s.Spec.Tranches[0].Approved {
		t.Fatalf("tranche 0 should NOT be approved after 1/2 votes")
	}

	// Duplicate vote by m1 must panic
	assertPanics(t, "duplicate committee vote", func() {
		ApproveMilestone(cross(cur), id, 0)
	})

	// 2nd committee vote (m2): hits 2-of-3 quorum -> unlocks immediately!
	simulateUserSend(m2, 0)
	ApproveMilestone(cross(cur), id, 0)
	if s := GetStream(id); !s.Spec.Tranches[0].Approved {
		t.Fatalf("tranche 0 MUST be approved after 2/3 votes")
	}

	// Test ApproveOperator + TransferStreamFrom atomic handoff & single-use approval clearing
	simulateUserSend(recip, 0)
	ApproveOperator(cross(cur), id, operator)

	// Unauthorized caller cannot call TransferStreamFrom
	simulateUserSend(outsider, 0)
	assertPanics(t, "unauthorized TransferStreamFrom", func() {
		TransferStreamFrom(cross(cur), id, recip, buyer)
	})

	// Authorized operator pulls stream to buyer; approval is cleared immediately after!
	simulateUserSend(operator, 0)
	TransferStreamFrom(cross(cur), id, recip, buyer)
	if s := GetStream(id); s.Recipient != buyer || s.ApprovedOperator != "" {
		t.Fatalf("unexpected post-operator transfer state: recip=%s op=%s", s.Recipient, s.ApprovedOperator)
	}

	// Buyer claims the committee-approved tranche cleanly
	simulateUserSend(buyer, 0)
	got := WithdrawMax(cross(cur), id)
	if got != 2_000_000 {
		t.Fatalf("expected 2000000 withdrawn by buyer, got %d", got)
	}
}

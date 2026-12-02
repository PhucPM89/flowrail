package flowrail

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
)

func TestO1EpochUnlockIndexAndPaginatedCalendar(cur realm, t *testing.T) {
	resetState()

	sender := testutils.TestAddress("p2_sender")
	recipA := testutils.TestAddress("p2_recipa")
	recipB := testutils.TestAddress("p2_recipb")

	t0 := int64(1_700_000_000)
	today := t0 / SecondsPerDay
	setTime(t0)

	// 1) Create Linear stream maturing on day +5 (10 GNOT)
	simulateUserSend(sender, 10_000_000)
	id1 := CreateLinear(cross(cur), recipA, NativeDenom, 10_000_000, t0, t0+5*SecondsPerDay, true, true, true, "Epoch Linear")

	// 2) Create Tranche stream with tranches on day +2 (3 GNOT) and day +10 (7 GNOT)
	simulateUserSend(sender, 10_000_000)
	t1 := t0 + 2*SecondsPerDay
	t2 := t0 + 10*SecondsPerDay
	id2 := CreateTranche(
		cross(cur), recipB, NativeDenom, t0, t2,
		strconv.FormatInt(t1, 10)+","+strconv.FormatInt(t2, 10),
		"3000000,7000000", "false,false", true, true, "Epoch Tranche",
	)

	sumBuckets := func() int64 {
		entries := GetDailyUnlockSchedule(NativeDenom, today, 30)
		var total int64
		for _, e := range entries {
			total += e.Amount
		}
		return total
	}

	// Exact conservation in O(days) daily epoch index: 10M + 3M + 7M = 20M
	if got := sumBuckets(); got != 20_000_000 {
		t.Fatalf("expected 20000000 across daily epoch buckets, got %d", got)
	}
	if d5 := getEpochMass(NativeDenom, (t0+5*SecondsPerDay)/SecondsPerDay); d5 != 10_000_000 {
		t.Fatalf("expected day+5 bucket = 10000000, got %d", d5)
	}
	if d2 := getEpochMass(NativeDenom, t1/SecondsPerDay); d2 != 3_000_000 {
		t.Fatalf("expected day+2 bucket = 3000000, got %d", d2)
	}

	// 3) TopUp id1 (+2 GNOT extends end by 1 day -> moves mass cleanly from day+5 to day+6)
	simulateUserSend(sender, 2_000_000)
	TopUp(cross(cur), id1, 2_000_000)
	if got := sumBuckets(); got != 22_000_000 {
		t.Fatalf("expected 22000000 after TopUp, got %d", got)
	}

	// 4) Advance 3 days, WithdrawMax from id2 (3 GNOT), Split id1, then Pull-Safe Cancel child
	setTime(t0 + 3*SecondsPerDay)
	simulateUserSend(recipB, 0)
	WithdrawMax(cross(cur), id2)

	audit := getAudit(NativeDenom)
	if got := sumBuckets(); got != audit.ActiveLocked {
		t.Fatalf("epoch bucket sum %d != ActiveLocked %d after withdraw", got, audit.ActiveLocked)
	}

	simulateUserSend(recipA, 0)
	keepID, childID := SplitStream(cross(cur), id1, recipB, 4000)
	if got := sumBuckets(); got != audit.ActiveLocked {
		t.Fatalf("epoch bucket sum %d != ActiveLocked %d after split (keep=%d child=%d)", got, audit.ActiveLocked, keepID, childID)
	}

	simulateUserSend(sender, 0)
	Cancel(cross(cur), childID)
	if got := sumBuckets(); got != audit.ActiveLocked {
		t.Fatalf("epoch bucket sum %d != ActiveLocked %d after pull-safe cancel", got, audit.ActiveLocked)
	}

	// 5) Paginated UnlockCalendarPage (page size 1) must exactly equal full GetUnlockCalendar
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
	if pj := GetUnlockCalendarPageJSON(NativeDenom, 0, 2); !strings.Contains(pj, `"nextOffset"`) {
		t.Fatalf("unexpected paginated calendar JSON: %s", pj)
	}
}

func TestMOfNMilestoneCommitteeApproval(cur realm, t *testing.T) {
	resetState()

	sender := testutils.TestAddress("comm_sender")
	recip := testutils.TestAddress("comm_recip")
	m1 := testutils.TestAddress("comm_m1")
	m2 := testutils.TestAddress("comm_m2")
	m3 := testutils.TestAddress("comm_m3")
	outsider := testutils.TestAddress("comm_outsider")

	t0 := int64(1_700_000_000)
	setTime(t0)

	simulateUserSend(sender, 5_000_000)
	id := CreateTranche(
		cross(cur), recip, NativeDenom, t0-100, t0+1000,
		strconv.FormatInt(t0-50, 10)+","+strconv.FormatInt(t0+500, 10),
		"2000000,3000000", "true,true", true, true, "Committee Grant",
	)

	// Configure 2-of-3 Milestone Committee
	simulateUserSend(sender, 0)
	SetMilestoneCommittee(cross(cur), id, m1.String()+","+m2.String()+","+m3.String(), 2)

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
	s := GetStream(id)
	if !s.Spec.Tranches[0].Approved {
		t.Fatalf("tranche 0 MUST be approved after 2/3 votes")
	}
	if s.WithdrawableAt(t0) != 2_000_000 {
		t.Fatalf("expected 2000000 withdrawable, got %d", s.WithdrawableAt(t0))
	}

	// Recipient claims the committee-approved tranche cleanly
	simulateUserSend(recip, 0)
	got := WithdrawMax(cross(cur), id)
	if got != 2_000_000 {
		t.Fatalf("expected 2000000 withdrawn, got %d", got)
	}
}

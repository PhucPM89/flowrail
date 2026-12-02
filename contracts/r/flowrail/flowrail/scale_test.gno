package flowrail

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
)

// TestCancelDeadlineWithdrawForAndUnlockCalendar verifies V2 institutional
// primitives: monotonic cancel-window tightening, pull-safe cancel claim,
// permissionless WithdrawFor cranker, and Proof-of-Lock Unlock Calendar buckets.
func TestCancelDeadlineWithdrawForAndUnlockCalendar(cur realm, t *testing.T) {
	resetState()
	sender := testutils.TestAddress("v2_sender")
	bob := testutils.TestAddress("v2_bob")
	cranker := testutils.TestAddress("v2_cranker")

	const t0 = int64(200_000)
	setTime(t0)
	simulateUserSend(sender, 10_000_000)

	// 10-day linear stream (10 GNOT).
	id := CreateLinear(cross(cur), bob, "ugnot", 10_000_000, t0, t0+10*86400, true, true, true, "10-day vested grant")

	// Tighten cancel window to t0 + 3600 (1 hour).
	simulateUserSend(sender, 0)
	SetCancelDeadline(cross(cur), id, t0+3600)

	// Trying to extend deadline to t0 + 7200 must panic (monotonic tightening only!).
	assertPanics(t, "extend cancel deadline", func() {
		SetCancelDeadline(cross(cur), id, t0+7200)
	})

	// Check Unlock Calendar at t0: 10% in 24h (1M), 60% in days 2-7 (6M), 30% in days 8-30 (3M).
	cal := GetUnlockCalendar("ugnot")
	if cal.TotalLocked != 10_000_000 || cal.Next24h != 1_000_000 || cal.Next7d != 6_000_000 || cal.Next30d != 3_000_000 {
		t.Fatalf("unexpected unlock calendar buckets: %+v", cal)
	}
	lockPage := Render("lock/ugnot")
	if !strings.Contains(lockPage, "Proof-of-Lock") || !strings.Contains(lockPage, "Next 24 Hours") {
		t.Fatalf("unexpected lock render:\n%s", lockPage)
	}
	jsonPage := Render("json")
	if !strings.Contains(jsonPage, `"solvent":true`) {
		t.Fatalf("unexpected json render:\n%s", jsonPage)
	}

	// After cancel deadline expires (t0 + 4000), Cancel MUST panic!
	setTime(t0 + 4000)
	simulateUserSend(sender, 0)
	assertPanics(t, "cancel after deadline", func() {
		Cancel(cross(cur), id)
	})

	// Third-party permissionless cranker triggers WithdrawFor -> funds go strictly to bob!
	setTime(t0 + 86400)
	simulateUserSend(cranker, 0)
	paid := WithdrawFor(cross(cur), id)
	if paid != 1_000_000 {
		t.Fatalf("WithdrawFor expected 1000000, got %d", paid)
	}
	if ok, msg := AuditStreamSum("ugnot"); !ok {
		t.Fatalf("audit failed: %s", msg)
	}
}

// TestO1ScalingAt200Streams verifies that creating 200 streams maintains exact
// O(1) incremental status counts, exact O(1) solvency, and bounded home Render().
func TestO1ScalingAt200Streams(cur realm, t *testing.T) {
	resetState()
	dao := testutils.TestAddress("scale_dao")
	rec := testutils.TestAddress("scale_rec")

	const t0 = int64(300_000)
	setTime(t0)

	const totalStreams = 200
	for i := 0; i < totalStreams; i++ {
		simulateUserSend(dao, 100_000)
		CreateLinear(cross(cur), rec, "ugnot", 100_000, t0, t0+10_000, true, false, true, "scale")
	}

	if statusCounts[StatusActive] != totalStreams {
		t.Fatalf("expected O(1) active count %d, got %d", totalStreams, statusCounts[StatusActive])
	}

	// O(1) solvency check & O(A) GetStatsJSON & bounded Render("") must succeed fast.
	if ok, msg := VerifyAccounting("ugnot"); !ok {
		t.Fatalf("O(1) VerifyAccounting failed: %s", msg)
	}
	stats := GetStatsJSON()
	if !strings.Contains(stats, `"active":200`) || !strings.Contains(stats, `"solvent":true`) {
		t.Fatalf("unexpected O(1) stats JSON: %s", stats)
	}
	home := Render("")
	if !strings.Contains(home, "`200` total") {
		t.Fatalf("unexpected home render at 200 streams")
	}

	// Cancel 10 streams -> active drops to 190, canceled rises to 10 in O(1).
	setTime(t0 + 2_500)
	simulateUserSend(dao, 0)
	for id := uint64(1); id <= 10; id++ {
		Cancel(cross(cur), id)
	}
	if statusCounts[StatusActive] != 190 || statusCounts[StatusCanceled] != 10 {
		t.Fatalf("expected active=190 canceled=10, got active=%d canceled=%d", statusCounts[StatusActive], statusCounts[StatusCanceled])
	}
	if ok, msg := AuditStreamSum("ugnot"); !ok {
		t.Fatalf("deep audit failed at 200 streams: %s", msg)
	}
}

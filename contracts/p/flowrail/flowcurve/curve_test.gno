package flowcurve

import (
	"math"
	"strings"
	"testing"
)

func TestMulDivOverflowSafety(t *testing.T) {
	// Near MaxInt64 * large duration / same duration must not overflow.
	huge := int64(math.MaxInt64 / 2)
	dur := int64(365 * 24 * 3600)
	got := MulDiv(huge, dur, dur)
	if got != huge {
		t.Fatalf("expected %d, got %d", huge, got)
	}

	// Half of huge over 10 years.
	tenYears := int64(10 * 365 * 24 * 3600)
	half := MulDiv(huge, tenYears/2, tenYears)
	if half != huge/2 {
		t.Fatalf("expected %d, got %d", huge/2, half)
	}

	// Zero operands.
	if MulDiv(0, 12345, 100) != 0 || MulDiv(12345, 0, 100) != 0 {
		t.Fatalf("expected 0 for zero operands")
	}
}

func TestLinearCurve(t *testing.T) {
	spec := CurveSpec{
		Kind:    CurveLinear,
		Deposit: 1_000_000,
		Start:   1000,
		End:     2000,
	}
	if err := ValidateSpec(spec); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	cases := [][2]int64{
		{500, 0},
		{1000, 0},
		{1250, 250_000},
		{1500, 500_000},
		{1999, 999_000},
		{2000, 1_000_000},
		{5000, 1_000_000},
	}
	for _, tc := range cases {
		got := VestedAt(spec, tc[0])
		if got != tc[1] {
			t.Fatalf("t=%d: expected %d, got %d", tc[0], tc[1], got)
		}
	}
	if rate := FlowRatePerSec(spec, 1500); rate != 1000 {
		t.Fatalf("expected rate 1000/s, got %d", rate)
	}
}

func TestCliffLinearProportionalAndCustom(t *testing.T) {
	// 1) Proportional catch-up cliff (CliffAmount == 0).
	prop := CurveSpec{
		Kind:    CurveCliffLinear,
		Deposit: 1_000_000,
		Start:   1000,
		Cliff:   1250,
		End:     2000,
	}
	if err := ValidateSpec(prop); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if v := VestedAt(prop, 1249); v != 0 {
		t.Fatalf("before cliff expected 0, got %d", v)
	}
	if v := VestedAt(prop, 1250); v != 250_000 {
		t.Fatalf("at proportional cliff expected 250000, got %d", v)
	}
	if v := VestedAt(prop, 1500); v != 500_000 {
		t.Fatalf("midpoint expected 500000, got %d", v)
	}
	if v := VestedAt(prop, 2000); v != 1_000_000 {
		t.Fatalf("end expected 1000000, got %d", v)
	}

	// 2) Custom cliff lump sum (40% at cliff, 60% linear over remaining time).
	custom := CurveSpec{
		Kind:        CurveCliffLinear,
		Deposit:     1_000_000,
		Start:       1000,
		Cliff:       1200,
		CliffAmount: 400_000,
		End:         2000,
	}
	if err := ValidateSpec(custom); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if v := VestedAt(custom, 1199); v != 0 {
		t.Fatalf("before custom cliff expected 0, got %d", v)
	}
	if v := VestedAt(custom, 1200); v != 400_000 {
		t.Fatalf("at custom cliff expected 400000, got %d", v)
	}
	if v := VestedAt(custom, 1600); v != 700_000 {
		t.Fatalf("halfway after cliff expected 700000, got %d", v)
	}
	if v := VestedAt(custom, 2000); v != 1_000_000 {
		t.Fatalf("at end expected 1000000, got %d", v)
	}
}

func TestTrancheMilestoneCurve(t *testing.T) {
	spec := CurveSpec{
		Kind:    CurveTranche,
		Deposit: 1_000_000,
		Start:   1000,
		End:     4000,
		Tranches: []Tranche{
			{UnlockAt: 2000, Amount: 200_000, RequireApproval: false},
			{UnlockAt: 3000, Amount: 300_000, RequireApproval: true, Approved: false},
			{UnlockAt: 4000, Amount: 500_000, RequireApproval: true, Approved: true},
		},
	}
	if err := ValidateSpec(spec); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if v := VestedAt(spec, 1999); v != 0 {
		t.Fatalf("expected 0, got %d", v)
	}
	if v := VestedAt(spec, 2000); v != 200_000 {
		t.Fatalf("expected 200000, got %d", v)
	}
	// At t=3500, milestone 2 is unapproved -> still 200_000.
	if v := VestedAt(spec, 3500); v != 200_000 {
		t.Fatalf("unapproved milestone leaked: got %d", v)
	}
	// At t=5000, milestone 1 + 3 unlocked (200k + 500k = 700k); milestone 2 remains locked.
	if v := VestedAt(spec, 5000); v != 700_000 {
		t.Fatalf("expected 700000, got %d", v)
	}
	// Approve milestone 2 -> full 1_000_000.
	spec.Tranches[1].Approved = true
	if v := VestedAt(spec, 5000); v != 1_000_000 {
		t.Fatalf("after approval expected 1000000, got %d", v)
	}
}

func TestExponentialCurveMonotonicity(t *testing.T) {
	for _, pow := range []uint8{2, 3, 4} {
		spec := CurveSpec{
			Kind:    CurveExponential,
			Deposit: 10_000_000,
			Start:   1000,
			End:     2000,
			Power:   pow,
		}
		if err := ValidateSpec(spec); err != nil {
			t.Fatalf("pow=%d err: %v", pow, err)
		}
		// At 50% time: quadratic = 25%, cubic = 12.5%, quartic = 6.25%.
		mid := VestedAt(spec, 1500)
		expectedMid := int64(10_000_000) >> pow
		if mid != expectedMid {
			t.Fatalf("pow=%d mid: expected %d, got %d", pow, expectedMid, mid)
		}
		// Verify strict non-decreasing monotonicity & bounds across 200 steps.
		var prev int64
		for step := int64(0); step <= 200; step++ {
			now := spec.Start + step*5
			v := VestedAt(spec, now)
			if v < prev || v > spec.Deposit {
				t.Fatalf("pow=%d monotonicity violation at t=%d: prev=%d cur=%d", pow, now, prev, v)
			}
			prev = v
		}
		if prev != spec.Deposit {
			t.Fatalf("pow=%d end must equal deposit, got %d", pow, prev)
		}
	}
}

func TestPauseFreezeAndResumeContinuity(t *testing.T) {
	spec := CurveSpec{
		Kind:    CurveLinear,
		Deposit: 1_000_000,
		Start:   1000,
		End:     2000,
	}
	// Pause at t=1400 (40% vested = 400_000).
	spec.PausedAt = 1400
	if v := VestedAt(spec, 1800); v != 400_000 {
		t.Fatalf("paused stream must stay frozen at 400000, got %d", v)
	}
	if rate := FlowRatePerSec(spec, 1800); rate != 0 {
		t.Fatalf("paused flow rate must be 0, got %d", rate)
	}

	// Resume at t=1900 -> pause duration = 500s.
	spec.TotalPaused += 1900 - spec.PausedAt
	spec.PausedAt = 0

	// Immediately at t=1900, vested must STILL be 400_000 (zero jump!).
	if v := VestedAt(spec, 1900); v != 400_000 {
		t.Fatalf("resume continuity broken: expected 400000, got %d", v)
	}
	// Effective end is now 2000 + 500 = 2500.
	if end := EffectiveEnd(spec, 1900); end != 2500 {
		t.Fatalf("expected effective end 2500, got %d", end)
	}
	if v := VestedAt(spec, 2200); v != 700_000 {
		t.Fatalf("at t=2200 expected 700000, got %d", v)
	}
	if v := VestedAt(spec, 2500); v != 1_000_000 {
		t.Fatalf("at effective end expected 1000000, got %d", v)
	}
}

func TestValidationRejectsBadSpecs(t *testing.T) {
	bad := []CurveSpec{
		{Kind: CurveLinear, Deposit: 0, Start: 10, End: 20},
		{Kind: CurveLinear, Deposit: 100, Start: 20, End: 20},
		{Kind: CurveCliffLinear, Deposit: 100, Start: 10, Cliff: 10, End: 20},
		{Kind: CurveCliffLinear, Deposit: 100, Start: 10, Cliff: 15, CliffAmount: 101, End: 20},
		{Kind: CurveExponential, Deposit: 100, Start: 10, End: 20, Power: 5},
		{Kind: CurveTranche, Deposit: 100, Start: 10, End: 20, Tranches: nil},
		{
			Kind: CurveTranche, Deposit: 100, Start: 10, End: 20,
			Tranches: []Tranche{{UnlockAt: 15, Amount: 60}, {UnlockAt: 20, Amount: 50}}, // sum != 100
		},
		{
			Kind: CurveTranche, Deposit: 100, Start: 10, End: 20,
			Tranches: []Tranche{{UnlockAt: 15, Amount: 50}, {UnlockAt: 15, Amount: 50}}, // duplicate timestamp
		},
	}
	for i, s := range bad {
		if err := ValidateSpec(s); err == nil {
			t.Fatalf("case %d: expected validation error, got nil", i)
		}
	}
}

func TestRenderASCII(t *testing.T) {
	spec := CurveSpec{
		Kind:    CurveExponential,
		Deposit: 1_000_000,
		Start:   1000,
		End:     2000,
		Power:   2,
	}
	chart := RenderASCII(spec, 1500, 24, 6)
	if !strings.Contains(chart, "100%") || !strings.Contains(chart, "Start") || !strings.Contains(chart, "End") {
		t.Fatalf("unexpected chart output:\n%s", chart)
	}
}

func TestDiscountedNPVAcrossCurves(t *testing.T) {
	const yr = int64(365 * 86400)
	t0 := int64(1_700_000_000)

	// 1. 0% discount -> TotalNPV strictly equals RemainingLocked, 0 haircut
	linSpec := CurveSpec{Kind: CurveLinear, Deposit: 10_000_000, Start: t0, End: t0 + yr}
	q0 := DiscountedNPV(linSpec, t0, 0, 0)
	if q0.TotalNPV != 10_000_000 || q0.HaircutBps != 0 {
		t.Fatalf("0%% discount must preserve exact principal, got %+v", q0)
	}

	// 2. 1-year Linear @ 10% APR -> midpoint ~0.5yr => NPV ~95.2% (haircut ~450-500 bps)
	qLin := DiscountedNPV(linSpec, t0, 0, 1000)
	if qLin.TotalNPV >= 10_000_000 || qLin.TotalNPV < 9_400_000 || qLin.HaircutBps < 400 || qLin.HaircutBps > 600 {
		t.Fatalf("unexpected 1y linear 10%% APR NPV: %+v", qLin)
	}

	// 3. Back-loaded Cubic (t^3) @ 10% APR MUST have strictly lower NPV (higher haircut)
	//    than Linear of identical deposit & duration because cashflows arrive later!
	expSpec := CurveSpec{Kind: CurveExponential, Deposit: 10_000_000, Start: t0, End: t0 + yr, Power: 3}
	qExp := DiscountedNPV(expSpec, t0, 0, 1000)
	if qExp.TotalNPV >= qLin.TotalNPV || qExp.HaircutBps <= qLin.HaircutBps {
		t.Fatalf("expected back-loaded cubic NPV (%+v) < linear NPV (%+v)", qExp, qLin)
	}

	// 4. Mid-stream check: already-claimable portion receives 0% time haircut
	qMid := DiscountedNPV(linSpec, t0+yr/2, 0, 1000)
	if qMid.ClaimableNow != 5_000_000 || qMid.TotalNPV < qMid.ClaimableNow || qMid.TotalNPV >= qMid.RemainingLocked {
		t.Fatalf("unexpected mid-stream NPV: %+v", qMid)
	}

	// 5. Tranche stream discounts each remaining tranche individually at its exact UnlockAt
	trSpec := CurveSpec{
		Kind:    CurveTranche,
		Deposit: 10_000_000,
		Start:   t0,
		End:     t0 + yr,
		Tranches: []Tranche{
			{UnlockAt: t0 + yr/2, Amount: 4_000_000},
			{UnlockAt: t0 + yr, Amount: 6_000_000},
		},
	}
	qTr := DiscountedNPV(trSpec, t0, 0, 1000)
	if qTr.TotalNPV >= 10_000_000 || qTr.TotalNPV < 9_100_000 {
		t.Fatalf("unexpected tranche NPV: %+v", qTr)
	}
}

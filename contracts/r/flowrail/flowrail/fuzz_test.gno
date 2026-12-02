package flowrail

import (
	"testing"

	"gno.land/p/flowrail/flowcurve"
	"gno.land/p/nt/testutils/v0"
)

var fuzzSeed uint64 = 987654321

func fuzzNext() int64 {
	fuzzSeed = fuzzSeed*1103515245 + 12345
	return int64((fuzzSeed >> 16) & 0x7fffffff)
}

func assertFuzzInvariants(t *testing.T, step int, baseDay int64) {
	t.Helper()
	audit := getAudit(NativeDenom)
	if audit == nil {
		return
	}
	ok, msg := VerifyAccounting(NativeDenom)
	if !ok {
		t.Fatalf("step %d: O(1) VerifyAccounting failed: %s", step, msg)
	}
	ok2, msg2 := AuditStreamSum(NativeDenom)
	if !ok2 {
		t.Fatalf("step %d: AuditStreamSum conservation failed: %s", step, msg2)
	}
	var statusTotal uint64
	for i := 0; i < 5; i++ {
		statusTotal += statusCounts[i]
	}
	if statusTotal != nextStreamID {
		t.Fatalf("step %d: statusCounts sum %d != nextStreamID %d", step, statusTotal, nextStreamID)
	}
	entries := GetDailyUnlockSchedule(NativeDenom, baseDay, 200)
	var bucketSum int64
	for i := 0; i < len(entries); i++ {
		bucketSum += entries[i].Amount
	}
	if bucketSum != audit.ActiveLocked {
		t.Fatalf("step %d: Slope-Delta + discrete daily sum %d != ActiveLocked %d", step, bucketSum, audit.ActiveLocked)
	}
}

// TestStatefulRandomizedInvariantFuzz executes 120 deterministic pseudo-random
// state transitions across CreateLinear, CreateCliff, CreateExponential, TopUp,
// Pause, Resume, WithdrawMax, WithdrawFor, SplitStream, TransferStream, and
// Pull-Safe Cancel — asserting ALL 4 core invariants after EVERY single step.
func TestStatefulRandomizedInvariantFuzz(cur realm, t *testing.T) {
	resetState()
	fuzzSeed = 987654321

	a0 := testutils.TestAddress("fuzz_a0")
	a1 := testutils.TestAddress("fuzz_a1")
	a2 := testutils.TestAddress("fuzz_a2")
	a3 := testutils.TestAddress("fuzz_a3")
	actors := []address{a0, a1, a2, a3}

	baseDay := int64(25_000)
	now := baseDay * SecondsPerDay
	setTime(now)

	var activeIDs []uint64

	// Seed 6 initial streams across Linear, Cliff, and Exponential curves
	for i := 0; i < 6; i++ {
		sender := actors[i%4]
		recip := actors[(i+1)%4]
		amt := int64(1_000_000 + (fuzzNext()%9)*500_000 + 137)
		durDays := int64(2 + fuzzNext()%10)
		simulateUserSend(sender, amt)
		var id uint64
		if i%3 == 0 {
			id = CreateLinear(cross(cur), recip, NativeDenom, amt, now, now+durDays*SecondsPerDay, true, true, true, "fuzz-lin")
		} else if i%3 == 1 {
			id = CreateCliff(cross(cur), recip, NativeDenom, amt, now, now+SecondsPerDay, amt/4, now+durDays*SecondsPerDay, true, true, true, "fuzz-cliff")
		} else {
			id = CreateExponential(cross(cur), recip, NativeDenom, amt, now, now+durDays*SecondsPerDay, 2, true, true, true, "fuzz-exp")
		}
		activeIDs = append(activeIDs, id)
		assertFuzzInvariants(t, i, baseDay)
	}

	// Execute 120 randomized stateful transitions
	for step := 0; step < 120; step++ {
		now += int64(fuzzNext() % (SecondsPerDay / 2))
		setTime(now)

		op := fuzzNext() % 8
		pickID := activeIDs[int(fuzzNext())%len(activeIDs)]
		s := GetStream(pickID)

		if op == 0 {
			if len(activeIDs) < 25 {
				si := int(fuzzNext()) % 4
				ri := (si + 1 + int(fuzzNext())%3) % 4
				amt := int64(500_000 + fuzzNext()%2_000_000)
				dur := int64(1+fuzzNext()%8) * SecondsPerDay
				simulateUserSend(actors[si], amt)
				nid := CreateLinear(cross(cur), actors[ri], NativeDenom, amt, now, now+dur, true, true, true, "fuzz-dyn")
				activeIDs = append(activeIDs, nid)
			}
		} else if op == 1 {
			if s.WithdrawableAt(now) > 0 {
				simulateUserSend(s.Recipient, 0)
				WithdrawMax(cross(cur), pickID)
			}
		} else if op == 2 {
			if s.WithdrawableAt(now) > 0 {
				simulateUserSend(actors[int(fuzzNext())%4], 0)
				WithdrawFor(cross(cur), pickID)
			}
		} else if op == 3 {
			if s.Status == StatusActive && s.Spec.Kind == flowcurve.CurveLinear && flowcurve.EffectiveTime(s.Spec, now) < s.Spec.End {
				vestedBefore := s.VestedAt(now)
				add := int64(500_000 + fuzzNext()%500_000)
				simulateUserSend(s.Sender, add)
				TopUp(cross(cur), pickID, add)
				vestedAfter := GetStream(pickID).VestedAt(now)
				if vestedAfter > vestedBefore {
					t.Fatalf("step %d: TopUp caused instant vesting jump: before=%d after=%d", step, vestedBefore, vestedAfter)
				}
			}
		} else if op == 4 {
			if s.Status == StatusActive && s.Pausable && flowcurve.EffectiveTime(s.Spec, now) < s.Spec.End {
				simulateUserSend(s.Sender, 0)
				Pause(cross(cur), pickID)
			} else if s.Status == StatusPaused {
				simulateUserSend(s.Sender, 0)
				Resume(cross(cur), pickID)
			}
		} else if op == 5 {
			effEnd := flowcurve.EffectiveEnd(s.Spec, now)
			if s.Status == StatusActive && s.Transferable && s.Spec.Kind != flowcurve.CurveExponential && s.SplitDepth < MaxSplitDepth && len(activeIDs) < 35 && now < effEnd {
				vested := s.VestedAt(now)
				rem := s.RemainingLocked()
				claimable := vested - s.Withdrawn
				if claimable < 0 {
					claimable = 0
				}
				if claimable > rem {
					claimable = rem
				}
				if rem-claimable >= 100 {
					var newRec address
					for j := 0; j < 4; j++ {
						if actors[j] != s.Sender && actors[j] != s.Recipient {
							newRec = actors[j]
							break
						}
					}
					simulateUserSend(s.Recipient, 0)
					bps := 2500 + int64(fuzzNext()%5000)
					keepID, childID := SplitStream(cross(cur), pickID, newRec, bps)
					activeIDs = append(activeIDs, keepID, childID)
				}
			}
		} else if op == 6 {
			if (s.Status == StatusActive || s.Status == StatusPaused) && s.Cancelable {
				simulateUserSend(s.Sender, 0)
				Cancel(cross(cur), pickID)
			}
		} else if op == 7 {
			if s.Status == StatusActive && s.Transferable {
				var newRec address
				for j := 0; j < 4; j++ {
					if actors[j] != s.Sender && actors[j] != s.Recipient {
						newRec = actors[j]
						break
					}
				}
				simulateUserSend(s.Recipient, 0)
				TransferStream(cross(cur), pickID, newRec)
			}
		}
		assertFuzzInvariants(t, step, baseDay)
	}
}

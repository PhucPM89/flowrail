package flowrail

import (
	"strconv"
	"strings"

	"gno.land/p/flowrail/flowcurve"
	"gno.land/p/nt/avl/v0"
)

var (
	streams          = avl.NewTree() // paddedID -> *Stream
	senderIndex      = avl.NewTree() // sender+"/"+paddedID -> uint64
	recipientIndex   = avl.NewTree() // recipient+"/"+paddedID -> uint64
	assetStreamIndex = avl.NewTree() // assetKey+"|"+paddedID -> uint64
	epochUnlockIndex = avl.NewTree() // assetKey+"#"+paddedDay -> int64 (O(1)-in-N daily unlock mass)
	assetAudits      = avl.NewTree() // assetKey -> *AssetAudit
	statusCounts     [5]uint64       // O(1) incremental counts indexed by Status
	nextStreamID     uint64
	reentrancyLock   bool
)

func padEpochDay(day int64) string {
	if day < 0 {
		day = 0
	}
	raw := strconv.FormatInt(day, 10)
	if len(raw) >= 12 {
		return raw
	}
	return strings.Repeat("0", 12-len(raw)) + raw
}

func epochIndexKey(assetKey string, day int64) string {
	return assetKey + "#" + padEpochDay(day)
}

func addEpochMass(assetKey string, day, delta int64) {
	if delta == 0 {
		return
	}
	k := epochIndexKey(assetKey, day)
	var existing int64
	if v := epochUnlockIndex.Get(k); v != nil {
		existing = v.(int64)
	}
	next := existing + delta
	if next <= 0 {
		epochUnlockIndex.Remove(k)
	} else {
		epochUnlockIndex.Set(k, next)
	}
}

func getEpochMass(assetKey string, day int64) int64 {
	if v := epochUnlockIndex.Get(epochIndexKey(assetKey, day)); v != nil {
		return v.(int64)
	}
	return 0
}

// computeStreamEpochEntries maps a stream's current RemainingLocked custody mass
// onto UTC day buckets so institutional unlock schedules can be queried in O(days)
// independent of total stream count N.
func computeStreamEpochEntries(s *Stream) []EpochEntry {
	rem := s.RemainingLocked()
	if rem <= 0 {
		return nil
	}
	if s.Status == StatusCanceled {
		return []EpochEntry{{Day: s.CanceledAt / SecondsPerDay, Amount: rem}}
	}
	if s.Spec.Kind == flowcurve.CurveTranche && len(s.Spec.Tranches) > 0 {
		// Allocate remaining locked mass across tranches from latest to earliest
		// (since earlier unlocked tranches are withdrawn first).
		var raw []EpochEntry
		left := rem
		for i := len(s.Spec.Tranches) - 1; i >= 0 && left > 0; i-- {
			amt := s.Spec.Tranches[i].Amount
			if amt > left {
				amt = left
			}
			raw = append(raw, EpochEntry{Day: s.Spec.Tranches[i].UnlockAt / SecondsPerDay, Amount: amt})
			left -= amt
		}
		return raw
	}
	// Continuous curves: record remaining locked mass at effective maturity day.
	endTs := s.Spec.End + s.Spec.TotalPaused
	return []EpochEntry{{Day: endTs / SecondsPerDay, Amount: rem}}
}

// syncStreamEpochIndex updates epochUnlockIndex incrementally in O(1) on every
// stream lifecycle transition (Create, Withdraw, TopUp, Resume, Cancel, Split).
func syncStreamEpochIndex(s *Stream) {
	for _, old := range s.EpochEntries {
		addEpochMass(s.AssetKey, old.Day, -old.Amount)
	}
	next := computeStreamEpochEntries(s)
	for _, entry := range next {
		addEpochMass(s.AssetKey, entry.Day, entry.Amount)
	}
	s.EpochEntries = next
}

func padID(id uint64) string {
	raw := strconv.FormatUint(id, 10)
	if len(raw) >= 20 {
		return raw
	}
	return strings.Repeat("0", 20-len(raw)) + raw
}

func indexKey(addr address, id uint64) string {
	return addr.String() + "/" + padID(id)
}

func assetIndexKey(assetKey string, id uint64) string {
	return assetKey + "|" + padID(id)
}

func mustGetStream(id uint64) *Stream {
	v := streams.Get(padID(id))
	if v == nil {
		panic("flowrail: stream not found")
	}
	return v.(*Stream)
}

func saveNewStream(s *Stream) {
	key := padID(s.ID)
	streams.Set(key, s)
	senderIndex.Set(indexKey(s.Sender, s.ID), s.ID)
	recipientIndex.Set(indexKey(s.Recipient, s.ID), s.ID)
	assetStreamIndex.Set(assetIndexKey(s.AssetKey, s.ID), s.ID)
	statusCounts[s.Status]++
	syncStreamEpochIndex(s)
}

// setStreamStatus maintains O(1) global status counters on every lifecycle change.
func setStreamStatus(s *Stream, next Status) {
	if s.Status == next {
		return
	}
	if statusCounts[s.Status] > 0 {
		statusCounts[s.Status]--
	}
	s.Status = next
	statusCounts[next]++
}

func reindexRecipient(s *Stream, oldRecipient, newRecipient address) {
	recipientIndex.Remove(indexKey(oldRecipient, s.ID))
	recipientIndex.Set(indexKey(newRecipient, s.ID), s.ID)
}

func getOrCreateAudit(assetKey, symbol string, decimals int) *AssetAudit {
	if v := assetAudits.Get(assetKey); v != nil {
		return v.(*AssetAudit)
	}
	a := &AssetAudit{
		AssetKey: assetKey,
		Symbol:   symbol,
		Decimals: decimals,
	}
	assetAudits.Set(assetKey, a)
	return a
}

func getAudit(assetKey string) *AssetAudit {
	if v := assetAudits.Get(assetKey); v != nil {
		return v.(*AssetAudit)
	}
	return nil
}

func listStreamIDsByPrefix(tree *avl.Tree, prefix string) []uint64 {
	start := prefix
	// Increment final separator byte ('/' 0x2f -> '0' 0x30, '|' 0x7c -> '}' 0x7d).
	last := prefix[len(prefix)-1]
	end := prefix[:len(prefix)-1] + string(byte(last+1))
	var ids []uint64
	tree.Iterate(start, end, func(_ string, val any) bool {
		ids = append(ids, val.(uint64))
		return false
	})
	return ids
}

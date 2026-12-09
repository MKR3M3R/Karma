package ch.duartesantos.opengym.wear

import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The set menu's events (addSet, removeSet, setKind), the phone's watch-sync.js half is in watch-sync.setkind.test.js. */
class SetMenuTest {
    private fun row(sid: String?, done: Boolean = false) = SetRow(w = 60.0, r = 8.0, done = done, sid = sid)
    private fun state(vararg sets: SetRow, mode: String = "reps"): SessionState {
        val e = Entry("bp", "Bench", mode = mode, sets = sets.toList())
        return SessionState(workout = ActiveWorkout(id = "w1", name = "Push", unit = "kg", entries = listOf(e)))
    }
    private fun sets(s: SessionState) = s.workout!!.entries[0].sets

    @Test fun addSetGoesAfterTheRowAndTellsThePhoneByIds() {
        val (s, ev) = SessionCore.addSet(state(row("a"), row("b")), 0, 0, "wNEW", 5000.0, "ev1")
        assertEquals(listOf("a", "wNEW", "b"), sets(s).map { it.sid })
        assertEquals("addSet", ev!!["type"]!!.jsonPrimitive.content)
        assertEquals("a", ev["after"]!!.jsonPrimitive.content)
        assertEquals("wNEW", ev["sid"]!!.jsonPrimitive.content)
        assertEquals(60.0, ev["w"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertFalse(sets(s)[1].done)
    }

    @Test fun addSetNeedsTheRowsIdAndNotCardio() {
        assertNull(SessionCore.addSet(state(row(null)), 0, 0, "x", 1.0, "e").second)
        assertNull(SessionCore.addSet(state(row("a"), mode = "cardio"), 0, 0, "x", 1.0, "e").second)
        assertNull(SessionCore.addSet(state(row("a")), 0, 5, "x", 1.0, "e").second)
    }

    @Test fun removeSetNeverTakesADoneSetOrTheLastOne() {
        val (s, ev) = SessionCore.removeSet(state(row("a"), row("b")), 0, 1, 5000.0, "ev")
        assertEquals(listOf("a"), sets(s).map { it.sid })
        assertEquals("removeSet", ev!!["type"]!!.jsonPrimitive.content)
        assertEquals("b", ev["sid"]!!.jsonPrimitive.content)
        assertNull(SessionCore.removeSet(state(row("a"), row("b", done = true)), 0, 1, 1.0, "e").second)
        assertNull(SessionCore.removeSet(state(row("a")), 0, 0, 1.0, "e").second)
        assertNull(SessionCore.removeSet(state(row(null), row("b")), 0, 0, 1.0, "e").second)
    }

    @Test fun setKindMarksTheRowAndSendsOnlyWhatItChanged() {
        var (s, ev) = SessionCore.setKind(state(row("a")), 0, 0, null, true, true, 5000.0, "e1")
        assertTrue(sets(s)[0].drop); assertTrue(sets(s)[0].failure); assertFalse(sets(s)[0].warmup)
        assertEquals("setKind", ev!!["type"]!!.jsonPrimitive.content)
        assertTrue(ev["drop"]!!.jsonPrimitive.boolean); assertTrue(ev["failure"]!!.jsonPrimitive.boolean)
        assertNull(ev["warmup"])
        // a warm-up is neither a drop set nor to failure
        val r = SessionCore.setKind(s, 0, 0, true, null, null, 6000.0, "e2")
        s = r.first; ev = r.second
        assertTrue(sets(s)[0].warmup); assertFalse(sets(s)[0].drop); assertFalse(sets(s)[0].failure)
        assertTrue(ev!!["warmup"]!!.jsonPrimitive.boolean)
        assertFalse(ev["drop"]!!.jsonPrimitive.boolean)
        assertFalse(ev["failure"]!!.jsonPrimitive.boolean)
    }

    @Test fun setKindDoesNothingWhenNothingChangesOrTheSetIsDone() {
        assertNull(SessionCore.setKind(state(row("a")), 0, 0, false, false, false, 1.0, "e").second)
        assertNull(SessionCore.setKind(state(row("a", done = true)), 0, 0, true, null, null, 1.0, "e").second)
        assertNull(SessionCore.setKind(state(row(null)), 0, 0, true, null, null, 1.0, "e").second)
    }

    @Test fun newKindsDecodeFromASnapshotAndOlderOnesStillDo() {
        val json = """{"v":1,"active":{"id":"w","name":"A","unit":"kg","cur":0,"restSec":90,"entries":[{"id":"x","name":"X","mode":"reps","sets":[{"w":1,"r":2,"done":false,"warmup":false,"drop":true,"failure":true,"sid":"a"},{"w":1,"r":2,"done":false,"warmup":false,"sid":"b"}]}]}}"""
        val snap = WireJson.decodeFromString(Snapshot.serializer(), json)
        val rows = snap.active!!.entries[0].sets
        assertTrue(rows[0].drop && rows[0].failure)
        assertFalse(rows[1].drop || rows[1].failure)
    }

    /* ---------- a snapshot sent before the phone applied the event ---------- */

    private fun snapOf(vararg sets: SetRow, wid: String = "w1", acked: List<String>? = null) =
        Snapshot(active = ActiveWorkout(id = wid, name = "Push", unit = "kg", entries = listOf(Entry("bp", "Bench", sets = sets.toList()))), acked = acked)

    @Test fun aStaleSnapshotDoesNotRevertASetMark() {
        val (s0, _) = SessionCore.setKind(state(row("a"), row("b")), 0, 0, null, true, null, 5000.0, "ev1")
        // the phone's snapshot, sent before it applied ev1
        val s1 = SessionCore.applySnapshot(s0, snapOf(row("a"), row("b")))
        assertTrue(sets(s1)[0].drop)
        assertEquals(1, s1.edits.size)
        // and again: laying it over twice is the same
        assertEquals(s1.workout, SessionCore.applySnapshot(s1, snapOf(row("a"), row("b"))).workout)
        // the phone shows it: done with, so what the phone does next is not undone
        val s2 = SessionCore.applySnapshot(s1, snapOf(row("a").copy(drop = true), row("b")))
        assertTrue(s2.edits.isEmpty())
        val s3 = SessionCore.applySnapshot(s2, snapOf(row("a"), row("b")))
        assertFalse(sets(s3)[0].drop)
    }

    @Test fun anAckEndsTheChange() {
        val (s0, _) = SessionCore.setKind(state(row("a")), 0, 0, true, null, null, 5000.0, "ev1")
        val s1 = SessionCore.applySnapshot(s0, snapOf(row("a"), acked = listOf("ev1")))
        assertTrue(s1.edits.isEmpty())
        assertFalse(sets(s1)[0].warmup)   // the phone's copy counts from here
    }

    @Test fun anAddedSetSurvivesASnapshotWithoutItAndIsNotDoubledByOneWithIt() {
        val (s0, _) = SessionCore.addSet(state(row("a"), row("b")), 0, 0, "wNEW", 5000.0, "ev1")
        val s1 = SessionCore.applySnapshot(s0, snapOf(row("a"), row("b")))
        assertEquals(listOf("a", "wNEW", "b"), sets(s1).map { it.sid })
        val s2 = SessionCore.applySnapshot(s1, snapOf(row("a"), row("wNEW"), row("b")))
        assertEquals(listOf("a", "wNEW", "b"), sets(s2).map { it.sid })
        assertTrue(s2.edits.isEmpty())
    }

    @Test fun aRemovedSetStaysGoneUntilThePhoneShowsIt() {
        val (s0, _) = SessionCore.removeSet(state(row("a"), row("b")), 0, 1, 5000.0, "ev1")
        val s1 = SessionCore.applySnapshot(s0, snapOf(row("a"), row("b")))
        assertEquals(listOf("a"), sets(s1).map { it.sid })
        val s2 = SessionCore.applySnapshot(s1, snapOf(row("a")))
        assertEquals(listOf("a"), sets(s2).map { it.sid })
        assertTrue(s2.edits.isEmpty())
    }

    @Test fun changesInOrderAndNotCarriedToAnotherWorkout() {
        var (s, _) = SessionCore.addSet(state(row("a")), 0, 0, "wNEW", 5000.0, "ev1")
        s = SessionCore.setKind(s, 0, 1, true, null, null, 5001.0, "ev2").first
        val s1 = SessionCore.applySnapshot(s, snapOf(row("a")))
        assertTrue(sets(s1)[1].warmup)
        val other = SessionCore.applySnapshot(s1, snapOf(row("a"), wid = "w2"))
        assertTrue(other.edits.isEmpty())
        assertEquals(listOf("a"), sets(other).map { it.sid })
        assertTrue(SessionCore.finish(s1, 6000.0, "f").first.edits.isEmpty())
    }
}

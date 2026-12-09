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
}

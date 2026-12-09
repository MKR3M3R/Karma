package ch.duartesantos.opengym.wear

import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The mobility page: the routines it reads, how a run steps through them, and the session it logs. */
class MobilityTest {
    private val routine = MobRoutine(
        "r1", "Morning", 4, listOf(
            MobItem("mob-neck-rotations", "Neck rotations", reps = 8, sides = true),
            MobItem(null, "My stretch", sec = 45, sets = 2),
        ),
    )

    @Test fun theSectionParsesFromTheExtras() {
        val x = Extras.parse("""{"v":1,"mobility":{"routines":[{"id":"r1","name":"Manhã","min":4,"items":[{"id":"mob-x","name":"Pescoço","reps":8,"sets":1,"sides":true}]}],
            "week":{"sessions":2,"days":2,"minutes":20},"recent":[{"d":"2026-12-08","min":12}],"more":1}}""")!!
        assertEquals("Pescoço", x.mobility!!.routines[0].items[0].name)
        assertTrue(x.mobility!!.routines[0].items[0].sides)
        assertEquals(20, x.mobility!!.week.minutes)
        assertNull(Extras.parse("""{"v":1}""")!!.mobility)
    }

    @Test fun aRunHasEverySetAndEachSideApart() {
        val steps = MobilityCore.steps(routine)
        assertEquals(listOf("L", "R", null, null), steps.map { it.side })
        assertEquals(listOf(1, 1, 1, 2), steps.map { it.setNo })
        assertEquals(listOf(0, 0, 1, 1), steps.map { it.itemIdx })
        assertEquals(8, steps[0].reps)
        assertEquals(45, steps[2].sec)
        assertNull(MobilityCore.start(routine.copy(items = emptyList()), 0))
    }

    @Test fun anItemIsDoneOnlyWhenAllItsStepsAre() {
        var run = MobilityCore.start(routine, 1000)!!
        run = MobilityCore.advance(run, true)     // left
        run = MobilityCore.advance(run, false)    // right skipped
        run = MobilityCore.advance(run, true)
        run = MobilityCore.advance(run, true)
        assertTrue(run.finished)
        assertFalse(MobilityCore.itemDone(run, 0))
        assertTrue(MobilityCore.itemDone(run, 1))
    }

    @Test fun theSessionGoesToThePhoneWithWholeMinutesAndWhatWasDone() {
        var run = MobilityCore.start(routine, 0)!!
        repeat(4) { run = MobilityCore.advance(run, true) }
        val (s, ev) = MobilityCore.session(SessionState(), run, 11 * 60_000L + 20_000, "2026-12-09", "e1")!!
        assertEquals("mobility", ev["type"]!!.jsonPrimitive.content)
        assertEquals(11, ev["min"]!!.jsonPrimitive.content.toInt())
        assertEquals("r1", ev["routineId"]!!.jsonPrimitive.content)
        val items = ev["items"]!!.jsonArray
        assertEquals("mob-neck-rotations", items[0].jsonObject["id"]!!.jsonPrimitive.content)
        assertEquals(8, items[0].jsonObject["reps"]!!.jsonPrimitive.content.toInt())
        assertEquals("My stretch", items[1].jsonObject["name"]!!.jsonPrimitive.content)
        assertEquals(2, items[1].jsonObject["sets"]!!.jsonPrimitive.content.toInt())
        assertTrue(items[1].jsonObject["done"]!!.jsonPrimitive.boolean)
        assertEquals(1, s.mobilityEdits.size)
    }

    @Test fun aShortRunIsOneMinuteAndNothingDoneIsNotSaved() {
        var run = MobilityCore.start(routine, 0)!!
        assertNull(MobilityCore.session(SessionState(), run, 5000, "2026-12-09", "e1"))
        run = MobilityCore.advance(run, true)
        assertEquals(1, MobilityCore.session(SessionState(), run, 5000, "2026-12-09", "e2")!!.second["min"]!!.jsonPrimitive.content.toInt())
    }

    @Test fun aSavedSessionCountsAtOnceUntilTheSnapshotAcksIt() {
        val section = MobilitySection(listOf(routine), MobWeek(1, 1, 10), listOf(MobRecent("2026-12-08", 10, "Evening")))
        var run = MobilityCore.start(routine, 0)!!
        run = MobilityCore.advance(run, true)
        var s = MobilityCore.session(SessionState(), run, 6 * 60_000L, "2026-12-09", "e1")!!.first
        val v = MobilityCore.view(section, s.mobilityEdits, "2026-12-09")!!
        assertEquals(2, v.week.sessions)
        assertEquals(16, v.week.minutes)
        assertEquals("Morning", v.recent[0].name)
        s = SessionCore.applySnapshot(s, Snapshot(acked = listOf("e1")))
        assertTrue(s.mobilityEdits.isEmpty())
        assertEquals(section, MobilityCore.view(section, s.mobilityEdits, "2026-12-09"))
    }
}

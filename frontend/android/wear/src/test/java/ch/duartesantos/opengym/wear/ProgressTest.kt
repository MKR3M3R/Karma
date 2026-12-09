package ch.duartesantos.opengym.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The progress page: the goals and ranges the phone works out, read as they are, and the lines the watch draws from them. */
class ProgressTest {
    @Test fun theSectionParsesFromTheExtras() {
        val x = Extras.parse("""{"v":1,"progress":{"goals":[
            {"id":"g1","title":"Treinos por semana","kind":"week","pct":67,"reached":false,"done":2,"target":3,"weeks":[3,2,0,3,1,3,3,2]},
            {"id":"g2","title":"Supino","kind":"lift","pct":40,"reached":false,"current":92.5,"target":100,"unit":"kg"}],
            "ranges":[{"r":"7d","workouts":3,"mobility":1,"minutes":12,"food":5,"weight":-0.4}],
            "labels":{"workouts":"Treinos","reached":"Atingida"},"more":1}}""")!!
        val p = x.progress!!
        assertEquals(2, p.goals.size)
        assertEquals(2, p.goals[0].done)
        assertEquals(92.5, p.goals[1].current!!, 0.0)
        assertEquals("Treinos", p.labels.workouts)
        assertNull(Extras.parse("""{"v":1}""")!!.progress)
    }

    @Test fun linesAndBars() {
        val week = GoalView("g1", "W", "week", 67, false, done = 2, target = 3.0, weeks = listOf(3, 2, 0, 3))
        assertEquals("2 / 3", ProgressCore.line(week))
        assertEquals("#+.#", ProgressCore.bars(week))
        val lift = GoalView("g2", "B", "lift", 40, false, target = 100.0, current = 92.5, unit = "kg")
        assertEquals("92.5 / 100 kg", ProgressCore.line(lift))
        assertEquals("- / 100 kg", ProgressCore.line(lift.copy(current = null)))
    }

    @Test fun aRangeShowsOnlyWhatIsNotZero() {
        val l = ProgressLabels(workouts = "Workouts", mobility = "Mobility", minutes = "min", food = "Food", weight = "Weight")
        assertEquals(
            listOf("Workouts" to "3", "Mobility" to "1 / 12 min", "Food" to "5", "Weight" to "-0.4"),
            ProgressCore.rows(RangeView("7d", 3, 1, 12, 5, -0.4), l),
        )
        assertEquals(listOf("Weight" to "+1.2"), ProgressCore.rows(RangeView("30d", weight = 1.2), l))
        assertEquals(emptyList<Pair<String, String>>(), ProgressCore.rows(RangeView("90d"), l))
    }
}

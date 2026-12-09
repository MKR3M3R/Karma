package ch.duartesantos.opengym.wear

import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The food page: the section it reads, what it logs, and what it never loses before the phone applies it. */
class FoodTest {
    private val oats = RecentFood("Oats", "g", 80.0, PerHundred(380.0, 13.0, 66.0, 7.0))
    private val section = FoodSection(
        today = "2026-12-09", totals = Macros(300, 10.0, 50.0, 5.0), targets = FoodTargets(kcal = 2400.0, water = 3000.0), water = 750,
        slots = FoodCore.SLOTS.map { SlotKcal(it, it.uppercase(), if (it == "breakfast") 300 else 0, if (it == "breakfast") 1 else 0) },
        recent = listOf(RecentFood("Rice", "g", 200.0, PerHundred(130.0, 2.7, 28.0, 0.3))),
    )

    @Test fun theSectionParsesFromTheExtras() {
        val x = Extras.parse("""{"v":1,"food":{"today":"2026-12-09","totals":{"kcal":300,"p":10,"c":50,"f":5},"targets":{"kcal":2400},
            "water":750,"slots":[{"slot":"lunch","label":"Almoço","kcal":0,"n":0}],"recent":[{"name":"Arroz","base":"g","amt":200,"per":{"kcal":130,"p":2.7,"c":28,"f":0.3}}],
            "labels":{"kcal":"kcal","p":"Prot"},"more":1}}""")!!
        assertEquals("Almoço", x.food!!.slots[0].label)
        assertEquals(2400.0, x.food!!.targets!!.kcal!!, 0.0)
        assertEquals("Prot", x.food!!.labels.p)
        assertNull(Extras.parse("""{"v":1}""")!!.food)
    }

    @Test fun aMealIsSentWithItsItemAndShownAtOnce() {
        val (s, ev) = FoodCore.logMeal(SessionState(), section, "2026-12-09", "lunch", oats, 5000.0, "e1")!!
        assertEquals("meal", ev["type"]!!.jsonPrimitive.content)
        assertEquals("lunch", ev["slot"]!!.jsonPrimitive.content)
        assertEquals("Oats", ev["item"]!!.jsonObject["name"]!!.jsonPrimitive.content)
        assertEquals(380.0, ev["item"]!!.jsonObject["per"]!!.jsonObject["kcal"]!!.jsonPrimitive.content.toDouble(), 0.0)
        val v = FoodCore.view(section, s.foodEdits)!!
        assertEquals(300 + 304, v.totals.kcal)
        assertEquals(304, v.slots.first { it.slot == "lunch" }.kcal)
        assertEquals("Oats", v.recent[0].name)
        assertEquals(2, v.recent.size)
    }

    @Test fun aFoodAlreadyRecentMovesToTheFrontWithoutDoubling() {
        val rice = section.recent[0].copy(amt = 150.0)
        val (s, _) = FoodCore.logMeal(SessionState(), section, "2026-12-09", "dinner", rice, 1.0, "e1")!!
        val v = FoodCore.view(section, s.foodEdits)!!
        assertEquals(1, v.recent.size)
        assertEquals(150.0, v.recent[0].amt, 0.0)
    }

    @Test fun badMealsAreRefused() {
        val st = SessionState()
        assertNull(FoodCore.logMeal(st, section, "2026-12-09", "brunch", oats, 1.0, "e"))
        assertNull(FoodCore.logMeal(st, section, "2026-12-10", "lunch", oats, 1.0, "e"))
        assertNull(FoodCore.logMeal(st, section, "2026-12-09", "lunch", oats.copy(amt = 0.0), 1.0, "e"))
        assertNull(FoodCore.logMeal(st, section, "2026-12-09", "lunch", oats.copy(name = " "), 1.0, "e"))
        assertNull(FoodCore.logMeal(st, section, "2026-12-09", "lunch", oats.copy(per = PerHundred(kcal = 5000.0)), 1.0, "e"))
        assertNull(FoodCore.logMeal(st, null, "2026-12-09", "lunch", oats, 1.0, "e"))
    }

    @Test fun waterIsSentAsTheTotalAndTheLastOneWins() {
        var s = FoodCore.setWater(SessionState(), section, 1000, 1.0, "e1")!!.first
        val (s2, ev) = FoodCore.setWater(s, section, 1250, 2.0, "e2")!!
        s = s2
        assertEquals(1250, ev["ml"]!!.jsonPrimitive.content.toInt())
        assertEquals("2026-12-09", ev["d"]!!.jsonPrimitive.content)
        assertEquals(1250, FoodCore.view(section, s.foodEdits)!!.water)
        assertNull(FoodCore.setWater(SessionState(), section, -1, 1.0, "e"))
        assertNull(FoodCore.setWater(SessionState(), section, 10001, 1.0, "e"))
    }

    @Test fun editsStayUntilAckedAndOtherDaysAreNotMixedIn() {
        var s = FoodCore.logMeal(SessionState(), section, "2026-12-08", "lunch", oats, 1.0, "e1")!!.first
        assertEquals(300, FoodCore.view(section, s.foodEdits)!!.totals.kcal)
        s = FoodCore.logMeal(s, section, "2026-12-09", "lunch", oats, 2.0, "e2")!!.first
        s = SessionCore.applySnapshot(s, Snapshot(acked = listOf("e1")))
        assertEquals(1, s.foodEdits.size)
        s = SessionCore.applySnapshot(s, Snapshot(acked = listOf("e2")))
        assertTrue(s.foodEdits.isEmpty())
    }

    @Test fun theHourPicksTheSlot() {
        assertEquals("breakfast", FoodCore.slotAt(8))
        assertEquals("lunch", FoodCore.slotAt(12))
        assertEquals("snack", FoodCore.slotAt(16))
        assertEquals("dinner", FoodCore.slotAt(20))
    }
}

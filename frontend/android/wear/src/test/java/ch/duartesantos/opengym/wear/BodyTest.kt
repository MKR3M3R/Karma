package ch.duartesantos.opengym.wear

import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The body page: the section it reads, what it logs, and the weights and measurements it never loses before the phone applies them. */
class BodyTest {
    private val section = BodySection(
        unit = "kg", target = 78.0,
        weights = listOf(WeightPoint("2026-12-08", 80.2), WeightPoint("2026-12-01", 81.0)),
        fields = listOf(BodyField("waist", "Waist", "cm", 88.0, "2026-12-01"), BodyField("bodyFat", "Body fat", "%", null, null)),
    )

    @Test fun theSectionParsesFromTheExtras() {
        val x = Extras.parse("""{"v":1,"body":{"unit":"lb","target":170.5,"weights":[{"d":"2026-12-08","w":176.4}],
            "fields":[{"key":"waist","label":"Cintura","unit":"in","value":34.6,"d":"2026-12-01"}],"x":1}}""")!!
        assertEquals("lb", x.body!!.unit)
        assertEquals(176.4, x.body!!.weights[0].w, 0.0)
        assertEquals("Cintura", x.body!!.fields[0].label)
        assertNull(Extras.parse("""{"v":1}""")!!.body)
    }

    @Test fun aWeightIsSentAsTheWeighInAndShownAtOnce() {
        val (s, ev) = BodyCore.logWeight(SessionState(), 79.44, 5000.0, "2026-12-09", "e1")!!
        assertEquals("weighIn", ev["type"]!!.jsonPrimitive.content)
        assertEquals(79.4, ev["w"]!!.jsonPrimitive.content.toDouble(), 0.0)
        val v = BodyCore.view(section, s.bodyEdits)!!
        assertEquals(WeightPoint("2026-12-09", 79.4), v.weights[0])
        assertEquals(-0.8, BodyCore.delta(v.weights)!!, 0.0)
        assertNull(BodyCore.logWeight(SessionState(), 0.0, 1.0, "d", "e"))
    }

    @Test fun aWeightForTheSameDayReplacesTheOldOne() {
        val (s, _) = BodyCore.logWeight(SessionState(), 80.0, 5000.0, "2026-12-08", "e1")!!
        val v = BodyCore.view(section, s.bodyEdits)!!
        assertEquals(listOf(WeightPoint("2026-12-08", 80.0), WeightPoint("2026-12-01", 81.0)), v.weights)
    }

    @Test fun aMeasurementIsCheckedAgainstTheFieldsThePhoneSent() {
        val (s, ev) = BodyCore.logMeasure(SessionState(), section, "waist", 86.44, 5000.0, "2026-12-09", "e1")!!
        assertEquals("measure", ev["type"]!!.jsonPrimitive.content)
        assertEquals("waist", ev["key"]!!.jsonPrimitive.content)
        assertEquals(86.4, ev["value"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertEquals(86.4, BodyCore.view(section, s.bodyEdits)!!.fields[0].value!!, 0.0)
        assertNull(BodyCore.logMeasure(SessionState(), section, "neck", 40.0, 1.0, "d", "e"))
        assertNull(BodyCore.logMeasure(SessionState(), section, "bodyFat", 120.0, 1.0, "d", "e"))
        assertNull(BodyCore.logMeasure(SessionState(), null, "waist", 80.0, 1.0, "d", "e"))
    }

    @Test fun anOlderEditDoesNotOverwriteALaterReadingOnThePhone() {
        val phone = section.copy(fields = listOf(BodyField("waist", "Waist", "cm", 90.0, "2026-12-10")))
        val (s, _) = BodyCore.logMeasure(SessionState(), phone, "waist", 86.0, 1.0, "2026-12-09", "e1")!!
        assertEquals(90.0, BodyCore.view(phone, s.bodyEdits)!!.fields[0].value!!, 0.0)
    }

    @Test fun editsStayUntilThePhoneAcksThem() {
        var s = BodyCore.logWeight(SessionState(), 79.0, 1.0, "2026-12-09", "e1")!!.first
        s = SessionCore.applySnapshot(s, Snapshot())
        assertEquals(1, s.bodyEdits.size)
        s = SessionCore.applySnapshot(s, Snapshot(acked = listOf("e1")))
        assertTrue(s.bodyEdits.isEmpty())
    }

    @Test fun noMoreThanThirtyAreKept() {
        var s = SessionState()
        for (i in 1..40) s = BodyCore.logWeight(s, 80.0 + i / 10.0, i.toDouble(), "2026-12-%02d".format(i % 28 + 1), "e$i")!!.first
        assertEquals(30, s.bodyEdits.size)
        assertNotNull(BodyCore.view(section, s.bodyEdits))
    }
}

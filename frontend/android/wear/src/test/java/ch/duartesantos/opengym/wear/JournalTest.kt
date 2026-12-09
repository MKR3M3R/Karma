package ch.duartesantos.opengym.wear

import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The diary page: the day notes the phone sends, what it logs, and what it never loses before the phone applies it. */
class JournalTest {
    private val section = JournalSection(
        today = "2026-12-09",
        tags = listOf(NoteTag("sick", "Sick"), NoteTag("rest", "Rest day")),
        note = null,
        notes = listOf(DatedNote("2026-12-08", "sick", "Flu"), DatedNote("2026-12-01", null, "Away")),
    )

    @Test fun theSectionParsesFromTheExtras() {
        val x = Extras.parse("""{"v":1,"journal":{"today":"2026-12-09","tags":[{"id":"sick","label":"Doente"}],
            "note":{"tag":"sick"},"notes":[{"d":"2026-12-08","text":"x"}],"more":1}}""")!!
        assertEquals("Doente", x.journal!!.tags[0].label)
        assertEquals("sick", x.journal!!.note!!.tag)
        assertNull(Extras.parse("""{"v":1}""")!!.journal)
    }

    @Test fun aQuickPickIsSentAndShownAtOnce() {
        val (s, ev) = JournalCore.setNote(SessionState(), section, "2026-12-09", "rest", null, 5000.0, "e1")!!
        assertEquals("dayNote", ev["type"]!!.jsonPrimitive.content)
        assertEquals("rest", ev["tag"]!!.jsonPrimitive.content)
        assertEquals("2026-12-09", ev["d"]!!.jsonPrimitive.content)
        assertTrue(ev["text"] == null)
        val v = JournalCore.view(section, s.journalEdits)!!
        assertEquals("rest", v.note!!.tag)
        assertEquals("2026-12-09", v.notes[0].d)
    }

    @Test fun aLineIsTrimmedAndLimited() {
        val (_, ev) = JournalCore.setNote(SessionState(), section, "2026-12-09", null, "  " + "x".repeat(300) + " ", 1.0, "e1")!!
        assertEquals(200, ev["text"]!!.jsonPrimitive.content.length)
    }

    @Test fun neitherClearsTheDayAndTheListFollows() {
        val (s, ev) = JournalCore.setNote(SessionState(), section, "2026-12-08", null, null, 1.0, "e1")!!
        assertTrue(ev["tag"] == null && ev["text"] == null)
        val v = JournalCore.view(section, s.journalEdits)!!
        assertEquals(listOf("2026-12-01"), v.notes.map { it.d })
    }

    @Test fun refusesAnUnknownPickAFutureDayAndNoSection() {
        assertNull(JournalCore.setNote(SessionState(), section, "2026-12-09", "party", null, 1.0, "e"))
        assertNull(JournalCore.setNote(SessionState(), section, "2026-12-10", "sick", null, 1.0, "e"))
        assertNull(JournalCore.setNote(SessionState(), null, "2026-12-09", "sick", null, 1.0, "e"))
    }

    @Test fun editsStayUntilAckedAndALaterOneWins() {
        var s = JournalCore.setNote(SessionState(), section, "2026-12-09", "sick", null, 1.0, "e1")!!.first
        s = JournalCore.setNote(s, section, "2026-12-09", "rest", "Deload", 2.0, "e2")!!.first
        assertEquals("rest", JournalCore.view(section, s.journalEdits)!!.note!!.tag)
        s = SessionCore.applySnapshot(s, Snapshot(acked = listOf("e1")))
        assertEquals(1, s.journalEdits.size)
        s = SessionCore.applySnapshot(s, Snapshot(acked = listOf("e2")))
        assertTrue(s.journalEdits.isEmpty())
    }
}

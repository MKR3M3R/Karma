package ch.duartesantos.opengym.wear

import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The watch's settings page: the extras it reads, the events it sends, and the phone's copy it never loses a change to. */
class SettingsTest {
    private val teal = AccentOption("teal", "#40c8e0", "#000000")

    @Test fun extrasParseAndKeepWhatTheyDoNotKnow() {
        val json = """{"v":1,"now":5,"future":{"a":1},"settings":{"haptics":false,"crown":"weight","show":{"hr":false,"rest":"plain"},
            "accent":"sky","accents":[{"id":"sky","hex":"#0a84ff","ink":"#ffffff"}],"lang":"pt-BR","langs":[["en","English"],["pt-BR","Português (Brasil)"]],"more":1}}"""
        val x = Extras.parse(json)!!
        assertEquals(5L, x.now)
        assertFalse(x.settings!!.haptics)
        assertEquals("weight", x.settings!!.crown)
        assertEquals("plain", x.settings!!.show.rest)
        assertEquals("#0a84ff", x.settings!!.accents[0].hex)
        assertEquals("Português (Brasil)", x.settings!!.langs[1][1])
        assertNull(Extras.parse("not json"))
        assertNotNull(Extras.parse("{}"))
    }

    @Test fun aChangeIsShownAtOnceAndSentWithItsKey() {
        val (s, ev) = SettingsCore.change(SessionState(), "haptics", "false", null, 5000.0, "e1")!!
        assertEquals("false", SettingsCore.valueOf(SettingsSection(), s.settingEdits, "haptics"))
        assertEquals("setting", ev["type"]!!.jsonPrimitive.content)
        assertEquals("haptics", ev["key"]!!.jsonPrimitive.content)
        assertFalse(ev["value"]!!.jsonPrimitive.boolean)
        val (s2, ev2) = SettingsCore.change(s, "crown", "weight", null, 5001.0, "e2")!!
        assertEquals("weight", ev2["value"]!!.jsonPrimitive.content)
        assertEquals(2, s2.settingEdits.size)
    }

    @Test fun badChangesAreRefused() {
        val s = SessionState()
        assertNull(SettingsCore.change(s, "haptics", "maybe", null, 1.0, "e"))
        assertNull(SettingsCore.change(s, "crown", "x", null, 1.0, "e"))
        assertNull(SettingsCore.change(s, "accent", "teal", null, 1.0, "e"))
        assertNull(SettingsCore.change(s, "theme", "dark", null, 1.0, "e"))
    }

    @Test fun aStaleSnapshotDoesNotRevertAChange() {
        var s = SettingsCore.change(SessionState(), "haptics", "false", null, 1.0, "e1")!!.first
        val stale = Snapshot(settings = WatchSettings(restHaptics = true, crown = "reps"))
        s = SessionCore.applySnapshot(s, stale)
        assertEquals(false, s.settings.restHaptics)
        assertEquals(1, s.settingEdits.size)
        // the phone shows it: done with, and a later change on the phone sticks
        s = SessionCore.applySnapshot(s, Snapshot(settings = WatchSettings(restHaptics = false)))
        assertTrue(s.settingEdits.isEmpty())
        s = SessionCore.applySnapshot(s, Snapshot(settings = WatchSettings(restHaptics = true)))
        assertEquals(true, s.settings.restHaptics)
    }

    @Test fun anAckEndsAChangeEvenWhenTheSnapshotDiffers() {
        var s = SettingsCore.change(SessionState(), "crown", "weight", null, 1.0, "e1")!!.first
        s = SessionCore.applySnapshot(s, Snapshot(settings = WatchSettings(crown = "reps"), acked = listOf("e1")))
        assertTrue(s.settingEdits.isEmpty())
        assertEquals("reps", s.settings.crown)
    }

    @Test fun anAccentCarriesItsColoursUntilThePhoneShowsThem() {
        var s = SettingsCore.change(SessionState(), "accent", "teal", teal, 1.0, "e1")!!.first
        s = SessionCore.applySnapshot(s, Snapshot(settings = WatchSettings(accent = "#bf5af2", onAccent = "#0c0e12")))
        assertEquals("#40c8e0", s.settings.accent)
        assertEquals("#000000", s.settings.onAccent)
        s = SessionCore.applySnapshot(s, Snapshot(settings = WatchSettings(accent = "#40C8E0", onAccent = "#000000")))
        assertTrue(s.settingEdits.isEmpty())
    }

    @Test fun showSwitchesLayOverTheShowObject() {
        val s = SettingsCore.change(SessionState(), "show.hr", "false", null, 1.0, "e1")!!.first
        val (st, left) = SettingsCore.overlay(WatchSettings(show = WatchShow(hr = true, kcal = false)), s.settingEdits)
        assertEquals(false, st.show!!.hr)
        assertEquals(false, st.show!!.kcal)
        assertEquals(1, left.size)
    }
}

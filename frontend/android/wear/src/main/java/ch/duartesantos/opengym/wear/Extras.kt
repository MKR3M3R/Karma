package ch.duartesantos.opengym.wear

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * What the phone sends besides the workout (lib/watch-extras.js, the data item /opengym/extras): one JSON of
 * sections, each an area of the app. A section the phone does not send is null here; one this watch does not
 * know is ignored. Kept apart from the snapshot, which stays small.
 */
@Serializable
data class Extras(
    val v: Int = 1,
    val now: Long? = null,
    val settings: SettingsSection? = null,
) {
    companion object {
        fun parse(json: String): Extras? = try { WireJson.decodeFromString(serializer(), json) } catch (_: Exception) { null }
    }
}

@Serializable
data class AccentOption(val id: String, val hex: String, val ink: String = "#000000")

/** The settings page: the watch's own switches, the app's accent and language, and what each can be. */
@Serializable
data class SettingsSection(
    val haptics: Boolean = true,
    val crown: String = "reps",
    val show: WatchShow = WatchShow(),
    val accent: String = "lime",
    val accents: List<AccentOption> = emptyList(),
    val lang: String = "en",
    /** [code, name in its own language] */
    val langs: List<List<String>> = emptyList(),
)

/**
 * A setting changed here that the phone has not shown yet (SessionState.settingEdits, by the setting's key).
 * `value` is "true"/"false" for a switch, else the choice; an accent also carries its colours.
 */
@Serializable
data class SettingEdit(val key: String, val value: String, val eventId: String, val hex: String? = null, val ink: String? = null)

/** The settings page's logic: what each key is, the event it sends, and the overlay on the phone's own copy. */
object SettingsCore {
    /** The settings page's switches, in order: the key, and whether the phone sends it as a switch. */
    val SWITCHES = listOf("haptics", "show.clip", "show.hr", "show.last", "show.kcal", "show.next", "show.zones")

    /** What the settings say now for `key`, with the changes waiting laid over. */
    fun valueOf(section: SettingsSection?, edits: Map<String, SettingEdit>, key: String): String {
        edits[key]?.let { return it.value }
        val s = section ?: SettingsSection()
        return when (key) {
            "haptics" -> s.haptics.toString()
            "crown" -> s.crown
            "show.clip" -> (s.show.clip ?: true).toString()
            "show.hr" -> s.show.showHr.toString()
            "show.last" -> s.show.showLast.toString()
            "show.kcal" -> s.show.showKcal.toString()
            "show.next" -> s.show.showNext.toString()
            "show.zones" -> s.show.showZones.toString()
            "show.rest" -> s.show.rest ?: "ring"
            "accent" -> s.accent
            "lang" -> s.lang
            else -> ""
        }
    }

    /** A change at the page: the edit to keep and the event to send (the phone checks the value again). */
    fun change(s0: SessionState, key: String, value: String, accent: AccentOption?, at: Double, id: String): Pair<SessionState, Event>? {
        val boolish = key == "haptics" || (key.startsWith("show.") && key != "show.rest")
        val okValue = when {
            boolish -> value == "true" || value == "false"
            key == "crown" -> value == "reps" || value == "weight"
            key == "show.rest" -> value == "ring" || value == "plain"
            key == "accent" -> accent != null && accent.id == value
            key == "lang" -> value.isNotEmpty() && value.length <= 8
            else -> false
        }
        if (!okValue) return null
        val edit = SettingEdit(key, value, id, hex = accent?.hex, ink = accent?.ink)
        val event = buildJsonObject {
            put("id", id); put("type", "setting"); put("key", key); put("at", at.toLong())
            if (boolish) put("value", value == "true") else put("value", value)
        }
        return s0.copy(settingEdits = s0.settingEdits + (key to edit)) to event
    }

    /**
     * The phone's settings with the changes made here laid over, and the changes still waiting: one the phone's
     * copy already shows is done with, and so is one whose event it acked (so a change made on the phone
     * afterwards is not undone). Applying it again changes nothing.
     */
    fun overlay(settings: WatchSettings, edits: Map<String, SettingEdit>, acked: Set<String> = emptySet()): Pair<WatchSettings, Map<String, SettingEdit>> {
        if (edits.isEmpty()) return settings to edits
        var st = settings
        val waiting = LinkedHashMap<String, SettingEdit>()
        for ((key, e) in edits) {
            if (e.eventId in acked) continue
            val shown = shownIn(st, key)
            val expected = if (key == "accent") e.hex else e.value
            if (shown != null && expected != null && shown.equals(expected, ignoreCase = true)) continue
            st = lay(st, key, e)
            waiting[key] = e
        }
        return st to waiting
    }

    private fun shownIn(s: WatchSettings, key: String): String? = when (key) {
        "haptics" -> s.restHaptics?.toString()
        "crown" -> s.crown
        "show.clip" -> s.show?.clip?.toString()
        "show.hr" -> s.show?.hr?.toString()
        "show.last" -> s.show?.last?.toString()
        "show.kcal" -> s.show?.kcal?.toString()
        "show.next" -> s.show?.next?.toString()
        "show.zones" -> s.show?.zones?.toString()
        "show.rest" -> s.show?.rest
        "accent" -> s.accent
        "lang" -> s.lang
        else -> null
    }

    private fun lay(s: WatchSettings, key: String, e: SettingEdit): WatchSettings {
        val show = s.show ?: WatchShow()
        val on = e.value == "true"
        return when (key) {
            "haptics" -> s.copy(restHaptics = on)
            "crown" -> s.copy(crown = e.value)
            "show.clip" -> s.copy(show = show.copy(clip = on))
            "show.hr" -> s.copy(show = show.copy(hr = on))
            "show.last" -> s.copy(show = show.copy(last = on))
            "show.kcal" -> s.copy(show = show.copy(kcal = on))
            "show.next" -> s.copy(show = show.copy(next = on))
            "show.zones" -> s.copy(show = show.copy(zones = on))
            "show.rest" -> s.copy(show = show.copy(rest = e.value))
            "accent" -> s.copy(accent = e.hex ?: s.accent, onAccent = e.ink ?: s.onAccent)
            "lang" -> s.copy(lang = e.value)
            else -> s
        }
    }
}

/** The screens behind the start screen's "More": a menu of the areas, and each area. */
enum class Hub { MENU, SETTINGS }

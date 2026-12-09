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
    val body: BodySection? = null,
    val journal: JournalSection? = null,
    val food: FoodSection? = null,
    val mobility: MobilitySection? = null,
    val progress: ProgressSection? = null,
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
enum class Hub { MENU, SETTINGS, BODY, DIARY, FOOD, MOBILITY, PROGRESS }

/** The body section (lib/watch-extras.js bodySection): weigh-ins newest first, the goal, the latest of each measurement. */
@Serializable
data class BodySection(
    val unit: String = "kg",
    val target: Double? = null,
    val weights: List<WeightPoint> = emptyList(),
    val fields: List<BodyField> = emptyList(),
)

@Serializable
data class WeightPoint(val d: String, val w: Double)

@Serializable
data class BodyField(val key: String, val label: String, val unit: String = "cm", val value: Double? = null, val d: String? = null)

/** A weight or measurement logged here that the phone has not applied yet (SessionState.bodyEdits). */
@Serializable
data class BodyEdit(val kind: String, val key: String, val value: Double, val d: String, val eventId: String)

/** The body page's logic: what to send, and the phone's section with what was logged here laid over it. */
object BodyCore {
    const val MAX_EDITS = 30

    /** A weight logged now: sent as the weigh-in the phone already knows, and kept until the phone applies it. */
    fun logWeight(s0: SessionState, w: Double, at: Double, d: String, id: String): Pair<SessionState, Event>? {
        val event = WeighIn.event(w, at, id) ?: return null
        val edit = BodyEdit("weight", "weight", Math.round(w * 10) / 10.0, d, id)
        return s0.copy(bodyEdits = (s0.bodyEdits + edit).takeLast(MAX_EDITS)) to event
    }

    /** A measurement logged now (the value in the unit the page showed); only a field the phone tracks. */
    fun logMeasure(s0: SessionState, section: BodySection?, key: String, value: Double, at: Double, d: String, id: String): Pair<SessionState, Event>? {
        val field = section?.fields?.firstOrNull { it.key == key } ?: return null
        if (!value.isFinite() || value < 0 || value > 100000 || (field.unit == "%" && value > 100)) return null
        val v = Math.round(value * 10) / 10.0
        val event = buildJsonObject {
            put("id", id); put("type", "measure"); put("key", key); put("value", v); put("at", at.toLong())
        }
        return s0.copy(bodyEdits = (s0.bodyEdits + BodyEdit("measure", key, v, d, id)).takeLast(MAX_EDITS)) to event
    }

    /** What the page shows: the phone's section, then what was logged here and is not applied yet, in the order it was made. */
    fun view(section: BodySection?, edits: List<BodyEdit>): BodySection? {
        if (section == null) return null
        var weights = section.weights
        var fields = section.fields
        for (e in edits) {
            if (e.kind == "weight") {
                weights = (weights.filter { it.d != e.d } + WeightPoint(e.d, e.value)).sortedByDescending { it.d }.take(30)
            } else {
                fields = fields.map { if (it.key == e.key && (it.d == null || it.d <= e.d)) it.copy(value = e.value, d = e.d) else it }
            }
        }
        return section.copy(weights = weights, fields = fields)
    }

    /** The change from the weigh-in before the latest (null with one). */
    fun delta(weights: List<WeightPoint>): Double? = if (weights.size < 2) null else Math.round((weights[0].w - weights[1].w) * 10) / 10.0
}


/** The diary section (lib/watch-extras.js journalSection): the phone's quick picks, today's day note, the last ones. */
@Serializable
data class JournalSection(
    val today: String = "",
    val tags: List<NoteTag> = emptyList(),
    val note: DayNote? = null,
    val notes: List<DatedNote> = emptyList(),
)

@Serializable
data class NoteTag(val id: String, val label: String)

@Serializable
data class DayNote(val tag: String? = null, val text: String? = null)

@Serializable
data class DatedNote(val d: String, val tag: String? = null, val text: String? = null)

/** A day note set here that the phone has not applied yet (SessionState.journalEdits): none of tag and text clears the day. */
@Serializable
data class JournalEdit(val d: String, val tag: String? = null, val text: String? = null, val eventId: String)

object JournalCore {
    const val MAX_EDITS = 20
    const val TEXT_MAX = 200

    /** A note for `d` (today or before): a quick pick, a line, both, or neither to clear it. Sent as the phone's day note. */
    fun setNote(s0: SessionState, section: JournalSection?, d: String, tag: String?, text: String?, at: Double, id: String): Pair<SessionState, Event>? {
        section ?: return null
        if (tag != null && section.tags.none { it.id == tag }) return null
        if (d.isEmpty() || d > section.today) return null
        val line = text?.trim()?.take(TEXT_MAX)?.takeIf { it.isNotEmpty() }
        val event = buildJsonObject {
            put("id", id); put("type", "dayNote"); put("d", d); put("at", at.toLong())
            if (tag != null) put("tag", tag)
            if (line != null) put("text", line)
        }
        return s0.copy(journalEdits = (s0.journalEdits + JournalEdit(d, tag, line, id)).takeLast(MAX_EDITS)) to event
    }

    /** The phone's section with what was set here and is not applied yet laid over it, in order. */
    fun view(section: JournalSection?, edits: List<JournalEdit>): JournalSection? {
        section ?: return null
        var notes = section.notes
        var today = section.note
        for (e in edits) {
            val empty = e.tag == null && e.text == null
            notes = notes.filter { it.d != e.d }.let { if (empty) it else (it + DatedNote(e.d, e.tag, e.text)).sortedByDescending { n -> n.d } }
            if (e.d == section.today) today = if (empty) null else DayNote(e.tag, e.text)
        }
        return section.copy(note = today, notes = notes.take(8))
    }
}

/** The food section (lib/watch-extras.js foodSection): today's totals beside the targets, water, the slots, recent foods, the phone's words. */
@Serializable
data class FoodSection(
    val today: String = "",
    val totals: Macros = Macros(),
    val targets: FoodTargets? = null,
    val water: Int = 0,
    val slots: List<SlotKcal> = emptyList(),
    val recent: List<RecentFood> = emptyList(),
    val labels: FoodLabels = FoodLabels(),
)

@Serializable
data class Macros(val kcal: Int = 0, val p: Double = 0.0, val c: Double = 0.0, val f: Double = 0.0)

@Serializable
data class FoodTargets(val kcal: Double? = null, val p: Double? = null, val c: Double? = null, val f: Double? = null, val water: Double? = null)

@Serializable
data class SlotKcal(val slot: String, val label: String = "", val kcal: Int = 0, val n: Int = 0)

@Serializable
data class PerHundred(val kcal: Double = 0.0, val p: Double = 0.0, val c: Double = 0.0, val f: Double = 0.0)

@Serializable
data class RecentFood(val name: String, val base: String = "g", val amt: Double = 100.0, val per: PerHundred = PerHundred())

@Serializable
data class FoodLabels(
    val kcal: String = "kcal", val p: String = "P", val c: String = "C", val f: String = "F",
    val water: String = "Water", val ml: String = "ml", val today: String = "Today", val nothing: String = "",
)

/** A meal or water logged here that the phone has not applied yet (SessionState.foodEdits). */
@Serializable
data class FoodEdit(val kind: String, val d: String, val slot: String = "", val item: RecentFood? = null, val ml: Int = 0, val eventId: String)

object FoodCore {
    const val MAX_EDITS = 30
    const val STEP_ML = 250
    val SLOTS = listOf("breakfast", "lunch", "dinner", "snack")

    private fun r1(v: Double) = Math.round(v * 10) / 10.0

    /** The slot to offer first, by the hour: what most people would be eating. */
    fun slotAt(hour: Int): String = when { hour < 11 -> "breakfast"; hour < 15 -> "lunch"; hour < 18 -> "snack"; else -> "dinner" }

    /** An item as the phone's meal item: its numbers are per 100 of the base, the amount scales them. */
    fun macrosOf(i: RecentFood): Macros = Macros(Math.round(i.per.kcal * i.amt / 100).toInt(), r1(i.per.p * i.amt / 100), r1(i.per.c * i.amt / 100), r1(i.per.f * i.amt / 100))

    /** A meal item in a slot, today or earlier: sent as the phone's `meal` event and shown at once. */
    fun logMeal(s0: SessionState, section: FoodSection?, d: String, slot: String, item: RecentFood, at: Double, id: String): Pair<SessionState, Event>? {
        section ?: return null
        if (slot !in SLOTS || d.isEmpty() || d > section.today || item.name.isBlank() || !(item.amt > 0) || item.amt > 5000) return null
        val p = item.per
        if (listOf(p.kcal, p.p, p.c, p.f).any { !it.isFinite() || it < 0 } || p.kcal > 1000) return null
        val event = buildJsonObject {
            put("id", id); put("type", "meal"); put("d", d); put("slot", slot); put("at", at.toLong())
            put("item", buildJsonObject {
                put("name", item.name); put("base", item.base); put("amt", item.amt)
                put("per", buildJsonObject { put("kcal", p.kcal); put("p", p.p); put("c", p.c); put("f", p.f) })
            })
        }
        return s0.copy(foodEdits = (s0.foodEdits + FoodEdit("meal", d, slot, item, 0, id)).takeLast(MAX_EDITS)) to event
    }

    /** The day's water set to `ml` (never below 0, never above the phone's 10 L): sent as the total it now is. */
    fun setWater(s0: SessionState, section: FoodSection?, ml: Int, at: Double, id: String): Pair<SessionState, Event>? {
        section ?: return null
        if (ml < 0 || ml > 10000) return null
        val event = buildJsonObject { put("id", id); put("type", "water"); put("d", section.today); put("ml", ml); put("at", at.toLong()) }
        return s0.copy(foodEdits = (s0.foodEdits + FoodEdit("water", section.today, "", null, ml, id)).takeLast(MAX_EDITS)) to event
    }

    /** The phone's section with what was logged here and is not applied yet laid over it, in order. */
    fun view(section: FoodSection?, edits: List<FoodEdit>): FoodSection? {
        section ?: return null
        var totals = section.totals
        var water = section.water
        var slots = section.slots
        var recent = section.recent
        for (e in edits) {
            if (e.d != section.today) continue
            if (e.kind == "water") { water = e.ml; continue }
            val it = e.item ?: continue
            val m = macrosOf(it)
            totals = Macros(totals.kcal + m.kcal, r1(totals.p + m.p), r1(totals.c + m.c), r1(totals.f + m.f))
            slots = slots.map { s -> if (s.slot == e.slot) s.copy(kcal = s.kcal + m.kcal, n = s.n + 1) else s }
            recent = (listOf(it) + recent.filter { r -> !(r.name.equals(it.name, true) && r.base == it.base) }).take(8)
        }
        return section.copy(totals = totals, water = water, slots = slots, recent = recent)
    }
}

/** The mobility section (lib/watch-extras.js mobilitySection): the routines with each dose worked out, the week, the last sessions. */
@Serializable
data class MobilitySection(
    val routines: List<MobRoutine> = emptyList(),
    val week: MobWeek = MobWeek(),
    val recent: List<MobRecent> = emptyList(),
)

@Serializable
data class MobRoutine(val id: String, val name: String, val min: Int = 1, val items: List<MobItem> = emptyList())

@Serializable
data class MobItem(val id: String? = null, val name: String, val sec: Int? = null, val reps: Int? = null, val sets: Int = 1, val sides: Boolean = false)

@Serializable
data class MobWeek(val sessions: Int = 0, val days: Int = 0, val minutes: Int = 0)

@Serializable
data class MobRecent(val d: String, val min: Int = 0, val name: String? = null)

/** A mobility session saved here that the phone has not applied yet (SessionState.mobilityEdits). */
@Serializable
data class MobilityEdit(val d: String, val min: Int, val name: String, val eventId: String)

/** One thing to do in a running routine: an item's set, one side of it for a per-side item. */
data class MobStep(val itemIdx: Int, val name: String, val sec: Int?, val reps: Int?, val side: String?, val setNo: Int, val sets: Int)

/** A routine being run: its steps, the one on screen, which are done, and when it began. */
data class MobRun(val routine: MobRoutine, val steps: List<MobStep>, val idx: Int = 0, val done: Set<Int> = emptySet(), val startAt: Long, val stepStartedAt: Long? = null) {
    val finished get() = idx >= steps.size
}

object MobilityCore {
    const val MAX_EDITS = 20

    /** Every set of every item in order, each side of a per-side item apart, as the phone counts its time. */
    fun steps(r: MobRoutine): List<MobStep> = r.items.flatMapIndexed { i, it ->
        (1..it.sets.coerceAtLeast(1)).flatMap { setNo ->
            (if (it.sides) listOf("L", "R") else listOf<String?>(null)).map { side -> MobStep(i, it.name, it.sec, it.reps, side, setNo, it.sets) }
        }
    }

    fun start(r: MobRoutine, at: Long): MobRun? = steps(r).takeIf { it.isNotEmpty() }?.let { MobRun(r, it, startAt = at) }

    /** The step is done (or skipped); the next one comes up. */
    fun advance(run: MobRun, done: Boolean): MobRun =
        run.copy(idx = run.idx + 1, done = if (done) run.done + run.idx else run.done, stepStartedAt = null)

    /** An item counts as done when every one of its steps was. */
    fun itemDone(run: MobRun, itemIdx: Int): Boolean =
        run.steps.withIndex().filter { it.value.itemIdx == itemIdx }.all { it.index in run.done }

    /** The run as the phone's session: whole minutes (at least 1) from start to `end`, each item with its dose and whether it was done. */
    fun session(s0: SessionState, run: MobRun, end: Long, d: String, id: String): Pair<SessionState, Event>? {
        if (run.done.isEmpty()) return null
        val min = Math.max(1, Math.round((end - run.startAt) / 60000.0).toInt())
        val event = buildJsonObject {
            put("id", id); put("type", "mobility"); put("d", d); put("min", min); put("at", end)
            put("routineId", run.routine.id); put("routineName", run.routine.name)
            put("items", kotlinx.serialization.json.JsonArray(run.routine.items.mapIndexed { i, it ->
                buildJsonObject {
                    if (it.id != null) put("id", it.id) else put("name", it.name)
                    if (it.sec != null) put("sec", it.sec) else if (it.reps != null) put("reps", it.reps)
                    if (it.sets > 1) put("sets", it.sets)
                    put("done", itemDone(run, i))
                }
            }))
        }
        return s0.copy(mobilityEdits = (s0.mobilityEdits + MobilityEdit(d, min, run.routine.name, id)).takeLast(MAX_EDITS)) to event
    }

    /** The phone's section with the sessions saved here and not applied yet counted in. */
    fun view(section: MobilitySection?, edits: List<MobilityEdit>, today: String): MobilitySection? {
        section ?: return null
        if (edits.isEmpty()) return section
        val week = edits.fold(section.week) { w, e -> w.copy(sessions = w.sessions + 1, minutes = w.minutes + e.min) }
        val days = (edits.map { it.d } + section.recent.map { it.d }).toSet().size.coerceAtLeast(section.week.days)
        return section.copy(
            week = week.copy(days = Math.max(week.days, Math.min(7, days))),
            recent = (edits.reversed().map { MobRecent(it.d, it.min, it.name) } + section.recent).take(5),
        )
    }
}

/** The progress section (lib/watch-extras.js progressSection): goals as the phone works them out, and the last 7, 30 and 90 days. Read only. */
@Serializable
data class ProgressSection(
    val goals: List<GoalView> = emptyList(),
    val ranges: List<RangeView> = emptyList(),
    val labels: ProgressLabels = ProgressLabels(),
)

@Serializable
data class GoalView(
    val id: String, val title: String = "", val kind: String = "week", val pct: Int = 0, val reached: Boolean = false,
    val done: Int? = null, val target: Double = 0.0, val weeks: List<Int> = emptyList(), val current: Double? = null, val unit: String? = null,
)

@Serializable
data class RangeView(val r: String, val workouts: Int = 0, val mobility: Int = 0, val minutes: Int = 0, val food: Int = 0, val weight: Double? = null)

@Serializable
data class ProgressLabels(
    val workouts: String = "Workouts", val mobility: String = "Mobility", val minutes: String = "min", val food: String = "Food",
    val weight: String = "Weight", val reached: String = "Reached",
)

object ProgressCore {
    /** "2 / 3" for a weekly goal, "92.5 / 100 kg" for a lift (a dash before the first estimate). */
    fun line(g: GoalView): String = if (g.kind == "lift")
        (g.current?.let { formatNumber(it) } ?: "-") + " / " + formatNumber(g.target) + (g.unit?.let { " $it" } ?: "")
    else (g.done ?: 0).toString() + " / " + formatNumber(g.target)

    /** The last eight weeks as a row of marks: the week's count against the target (full, part, none). */
    fun bars(g: GoalView): String = g.weeks.joinToString("") { c ->
        if (g.target <= 0) "." else if (c >= g.target) "#" else if (c > 0) "+" else "."
    }

    /** The range's rows worth showing: only the counts that are not zero, in the phone's words. */
    fun rows(r: RangeView, l: ProgressLabels): List<Pair<String, String>> = buildList {
        if (r.workouts > 0) add(l.workouts to r.workouts.toString())
        if (r.mobility > 0) add(l.mobility to r.mobility.toString() + " / " + r.minutes + " " + l.minutes)
        if (r.food > 0) add(l.food to r.food.toString())
        r.weight?.let { add(l.weight to (if (it > 0) "+" else "") + formatNumber(it)) }
    }
}

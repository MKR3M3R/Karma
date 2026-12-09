package ch.duartesantos.opengym.wear.ui

import android.app.RemoteInput
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Text
import ch.duartesantos.opengym.wear.BodyCore
import ch.duartesantos.opengym.wear.FoodCore
import ch.duartesantos.opengym.wear.PerHundred
import ch.duartesantos.opengym.wear.RecentFood
import ch.duartesantos.opengym.wear.Hex
import ch.duartesantos.opengym.wear.Hub
import ch.duartesantos.opengym.wear.JournalCore
import ch.duartesantos.opengym.wear.R
import ch.duartesantos.opengym.wear.SettingsCore
import ch.duartesantos.opengym.wear.WearStore

/**
 * The areas behind "More" on the start screen: a menu, and each area under it. Back (the swipe) goes one
 * step up. Everything here works from what the phone last sent (WearStore.extras), also with the phone away.
 */
@Composable
fun HubScreen(hub: Hub) {
    BackHandler { WearStore.hub.value = if (hub == Hub.MENU) null else Hub.MENU }
    when (hub) {
        Hub.MENU -> MenuScreen()
        Hub.SETTINGS -> SettingsScreen()
        Hub.BODY -> BodyScreen()
        Hub.DIARY -> DiaryScreen()
        Hub.FOOD -> FoodScreen()
    }
}

@Composable
private fun HubList(content: androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope.() -> Unit) {
    val list = rememberTransformingLazyColumnState()
    TransformingLazyColumn(
        state = list, modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 12.dp, end = 12.dp, top = 30.dp, bottom = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp),
        content = content,
    )
}

@Composable
private fun MenuScreen() {
    HubList {
        item { RowButton(stringResource(R.string.measurements), Modifier.fillMaxWidth(), icon = G.HEART) { WearStore.hub.value = Hub.BODY } }
        item { RowButton(stringResource(R.string.calories), Modifier.fillMaxWidth(), icon = G.PLUS) { WearStore.hub.value = Hub.FOOD } }
        item { RowButton(stringResource(R.string.note), Modifier.fillMaxWidth(), icon = G.FLAG) { WearStore.hub.value = Hub.DIARY } }
        item { RowButton(stringResource(R.string.settings), Modifier.fillMaxWidth(), icon = G.CROWN) { WearStore.hub.value = Hub.SETTINGS } }
        item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { WearStore.hub.value = null } }
    }
}

@Composable
private fun SettingsScreen() {
    val extras by WearStore.extras.collectAsState()
    val s by WearStore.state.collectAsState()
    val section = extras?.settings
    val edits = s.settingEdits
    var picker by remember { mutableStateOf<String?>(null) }
    val accent = LocalAccent.current.accent
    fun v(key: String) = SettingsCore.valueOf(section, edits, key)
    when (picker) {
        "accent" -> {
            BackHandler { picker = null }
            HubList {
                item { Quiet(stringResource(R.string.accent_color), 13.sp, lines = 1) }
                items((section?.accents ?: emptyList()).chunked(3)) { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        for (a in row) {
                            val c = Hex.argb(a.hex)?.let { Color(it) } ?: continue
                            val on = v("accent").equals(a.id, ignoreCase = true)
                            Box(Modifier.size(Og.Tap).background(c, CircleShape).border(if (on) 3.dp else 0.dp, Og.Text, CircleShape)
                                .clickable { WearStore.changeSetting("accent", a.id); picker = null })
                        }
                    }
                }
                item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { picker = null } }
            }
            return
        }
        "lang" -> {
            BackHandler { picker = null }
            HubList {
                item { Quiet(stringResource(R.string.language), 13.sp, lines = 1) }
                items(section?.langs ?: emptyList()) { l ->
                    val code = l.getOrNull(0) ?: return@items
                    RowButton(l.getOrNull(1) ?: code, Modifier.fillMaxWidth(), tint = if (v("lang") == code) accent else Og.Text,
                        icon = if (v("lang") == code) G.CHECK else null, lines = 1) { WearStore.changeSetting("lang", code); picker = null }
                }
                item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { picker = null } }
            }
            return
        }
    }
    // Without the phone's section yet (never synced): nothing to change, and the page says so.
    HubList {
        if (section == null) {
            item { Quiet(stringResource(R.string.not_synced), 13.sp, lines = 2) }
            item { Quiet(stringResource(R.string.open_phone_once), 12.sp, lines = 4) }
        } else {
            val names = listOf("haptics" to R.string.vibrate, "show.hr" to R.string.heart_rate, "show.kcal" to R.string.calories,
                "show.next" to R.string.next_exercise, "show.zones" to R.string.zones)
            for ((key, res) in names) {
                item {
                    val on = v(key) == "true"
                    RowButton(stringResource(res) + "  " + stringResource(if (on) R.string.on else R.string.off), Modifier.fillMaxWidth(),
                        tint = if (on) accent else Og.Label2, icon = if (on) G.CHECK else null, lines = 1) {
                        WearStore.changeSetting(key, (!on).toString())
                    }
                }
            }
            item {
                val weight = v("crown") == "weight"
                RowButton(stringResource(if (weight) R.string.weight else R.string.reps), Modifier.fillMaxWidth(), icon = G.CROWN, lines = 1) {
                    WearStore.changeSetting("crown", if (weight) "reps" else "weight")
                }
            }
            item { RowButton(stringResource(R.string.accent_color), Modifier.fillMaxWidth(), lines = 1) { picker = "accent" } }
            item {
                val name = section.langs.firstOrNull { it.getOrNull(0) == v("lang") }?.getOrNull(1) ?: v("lang")
                RowButton(name, Modifier.fillMaxWidth(), lines = 1) { picker = "lang" }
            }
        }
        item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { WearStore.hub.value = Hub.MENU } }
    }
}

/**
 * Body: the weight with its change and goal, a button to log one, the last weigh-ins, and the measurements the phone
 * tracks, each a tap to log today's value. What is logged here shows at once and goes to the phone when it can.
 */
@Composable
private fun BodyScreen() {
    val extras by WearStore.extras.collectAsState()
    val s by WearStore.state.collectAsState()
    val body = BodyCore.view(extras?.body, s.bodyEdits)
    var typing by remember { mutableStateOf<String?>(null) }   // "weight" or a field's key
    val accent = LocalAccent.current.accent
    typing?.let { which ->
        BackHandler { typing = null }
        if (which == "weight") {
            val kg = (body?.unit ?: "kg") == "kg"
            KeypadView(decimals = 1, unit = body?.unit ?: "kg", range = (if (kg) 20.0 else 40.0)..(if (kg) 400.0 else 900.0),
                start = body?.weights?.firstOrNull()?.w ?: 0.0, onSave = { WearStore.logWeight(it); typing = null }, onClose = { typing = null })
        } else {
            val f = body?.fields?.firstOrNull { it.key == which }
            KeypadView(decimals = 1, unit = f?.unit, range = 0.0..(if (f?.unit == "%") 100.0 else 400.0), start = f?.value ?: 0.0,
                onSave = { WearStore.logMeasure(which, it); typing = null }, onClose = { typing = null })
        }
        return
    }
    HubList {
        if (body == null) {
            item { Quiet(stringResource(R.string.not_synced), 13.sp, lines = 2) }
            item { Quiet(stringResource(R.string.open_phone_once), 12.sp, lines = 4) }
        } else {
            val latest = body.weights.firstOrNull()
            item {
                Quiet(stringResource(R.string.body_weight), 12.sp, lines = 1)
            }
            item {
                Text(if (latest != null) "${ch.duartesantos.opengym.wear.formatNumber(latest.w)} ${body.unit}" else "-",
                    style = Og.Number, fontSize = 28.sp, color = accent)
            }
            item {
                val delta = BodyCore.delta(body.weights)
                val line = listOfNotNull(
                    delta?.let { (if (it > 0) "+" else "") + ch.duartesantos.opengym.wear.formatNumber(it) },
                    body.target?.let { "-> " + ch.duartesantos.opengym.wear.formatNumber(it) },
                ).joinToString("   ")
                if (line.isNotEmpty()) Quiet(line, 13.sp, lines = 1)
            }
            item { PrimaryButton(stringResource(R.string.body_weight), Modifier.fillMaxWidth(), icon = G.PLUS) { typing = "weight" } }
            items(body.weights.take(5)) { p -> Quiet("${p.d.takeLast(5)}  ${ch.duartesantos.opengym.wear.formatNumber(p.w)} ${body.unit}", 12.sp, lines = 1) }
            if (body.fields.isNotEmpty()) item { Quiet(stringResource(R.string.measurements), 12.sp, lines = 1) }
            items(body.fields) { f ->
                RowButton(f.label + "  " + (f.value?.let { ch.duartesantos.opengym.wear.formatNumber(it) + " " + f.unit } ?: "-"),
                    Modifier.fillMaxWidth(), lines = 2) { typing = f.key }
            }
        }
        item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { WearStore.hub.value = Hub.MENU } }
    }
}

/**
 * Diary: today's day note (the phone's quick picks and a line of your own) and the last notes. A pick is a tap, tapping
 * the one that is set clears it; a line is typed or spoken with the watch's own input screen.
 */
@Composable
private fun DiaryScreen() {
    val extras by WearStore.extras.collectAsState()
    val s by WearStore.state.collectAsState()
    val j = JournalCore.view(extras?.journal, s.journalEdits)
    val accent = LocalAccent.current.accent
    val label = stringResource(R.string.add_note)
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val text = try { r.data?.let { RemoteInput.getResultsFromIntent(it)?.getCharSequence("note")?.toString() } } catch (_: Exception) { null }
        if (!text.isNullOrBlank()) WearStore.setDayNote(JournalCore.view(WearStore.extras.value?.journal, WearStore.state.value.journalEdits)?.note?.tag, text)
    }
    HubList {
        if (j == null) {
            item { Quiet(stringResource(R.string.not_synced), 13.sp, lines = 2) }
            item { Quiet(stringResource(R.string.open_phone_once), 12.sp, lines = 4) }
        } else {
            val note = j.note
            item { Quiet(stringResource(R.string.today), 12.sp, lines = 1) }
            for (tag in j.tags) {
                item {
                    val on = note?.tag == tag.id
                    RowButton(tag.label, Modifier.fillMaxWidth(), tint = if (on) accent else Og.Text, icon = if (on) G.CHECK else null, lines = 1) {
                        WearStore.setDayNote(if (on) null else tag.id, note?.text)
                    }
                }
            }
            item {
                RowButton(note?.text ?: label, Modifier.fillMaxWidth(), icon = G.PLUS, lines = 2) {
                    try {
                        val input = RemoteInput.Builder("note").setLabel(label).build()
                        val intent = Intent("android.support.wearable.input.action.REMOTE_INPUT")
                            .putExtra("android.support.wearable.input.extra.REMOTE_INPUTS", arrayOf(input))
                        launcher.launch(intent)
                    } catch (_: Exception) { /* no input screen on this watch: the quick picks still work */ }
                }
            }
            if (note != null) item { RowButton(stringResource(R.string.clear), Modifier.fillMaxWidth(), tint = Og.Red, lines = 1) { WearStore.setDayNote(null, null) } }
            val older = j.notes.filter { it.d != j.today }
            for (n in older) {
                item {
                    val tagLabel = j.tags.firstOrNull { it.id == n.tag }?.label
                    Quiet(n.d.takeLast(5) + "  " + listOfNotNull(tagLabel, n.text).joinToString(" · "), 12.sp, lines = 2)
                }
            }
        }
        item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { WearStore.hub.value = Hub.MENU } }
    }
}

/**
 * Food: today's calories beside the target, the macros, water with a tap each way, and the foods logged lately, a tap to
 * log one again (the slot is asked, the hour's guess first). A quick add of calories covers the rest. Words and numbers
 * come from the phone's diary; what is logged here shows at once and reaches the phone when it can.
 */
@Composable
private fun FoodScreen() {
    val extras by WearStore.extras.collectAsState()
    val s by WearStore.state.collectAsState()
    val food = FoodCore.view(extras?.food, s.foodEdits)
    var pick by remember { mutableStateOf<RecentFood?>(null) }   // a food waiting for its slot
    var quick by remember { mutableStateOf(false) }
    val accent = LocalAccent.current.accent
    if (food != null && quick) {
        BackHandler { quick = false }
        KeypadView(decimals = 0, unit = food.labels.kcal, range = 1.0..5000.0, start = 100.0,
            onSave = { kcal -> pick = RecentFood("+ " + kcal.toInt() + " " + food.labels.kcal, "g", 100.0, PerHundred(kcal = kcal)); quick = false },
            onClose = { quick = false })
        return
    }
    val waiting = pick
    if (food != null && waiting != null) {
        BackHandler { pick = null }
        val first = FoodCore.slotAt(java.time.LocalTime.now().hour)
        HubList {
            item { Quiet(waiting.name, 13.sp, lines = 2) }
            for (slot in listOf(first) + FoodCore.SLOTS.filter { it != first }) {
                item {
                    val label = food.slots.firstOrNull { it.slot == slot }?.label ?: slot
                    RowButton(label, Modifier.fillMaxWidth(), tint = if (slot == first) accent else Og.Text, lines = 1) {
                        WearStore.logMeal(slot, waiting); pick = null
                    }
                }
            }
            item { RowButton(stringResource(R.string.cancel), Modifier.fillMaxWidth(), lines = 1) { pick = null } }
        }
        return
    }
    HubList {
        if (food == null) {
            item { Quiet(stringResource(R.string.not_synced), 13.sp, lines = 2) }
            item { Quiet(stringResource(R.string.open_phone_once), 12.sp, lines = 4) }
        } else {
            val goal = food.targets?.kcal
            item { Quiet(food.labels.today, 12.sp, lines = 1) }
            item {
                Text(food.totals.kcal.toString() + (goal?.let { " / " + it.toInt() } ?: "") + " " + food.labels.kcal,
                    style = Og.Number, fontSize = 22.sp, color = accent)
            }
            item {
                Quiet(food.labels.p + " " + ch.duartesantos.opengym.wear.formatNumber(food.totals.p) + "  " +
                    food.labels.c + " " + ch.duartesantos.opengym.wear.formatNumber(food.totals.c) + "  " +
                    food.labels.f + " " + ch.duartesantos.opengym.wear.formatNumber(food.totals.f), 12.sp, lines = 1)
            }
            item {
                val wGoal = food.targets?.water
                Quiet(food.labels.water + " " + food.water + (wGoal?.let { " / " + it.toInt() } ?: "") + " " + food.labels.ml, 12.sp, lines = 1)
            }
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    RowButton("-" + FoodCore.STEP_ML, Modifier.weight(1f), enabled = food.water > 0, lines = 1) { WearStore.addWater(-FoodCore.STEP_ML) }
                    RowButton("+" + FoodCore.STEP_ML, Modifier.weight(1f), lines = 1) { WearStore.addWater(FoodCore.STEP_ML) }
                }
            }
            item { RowButton("+ " + food.labels.kcal, Modifier.fillMaxWidth(), icon = G.PLUS, lines = 1) { quick = true } }
            items(food.recent) { r ->
                RowButton(r.name + "  " + ch.duartesantos.opengym.wear.formatNumber(r.amt) + r.base, Modifier.fillMaxWidth(), lines = 2) { pick = r }
            }
        }
        item { RowButton(stringResource(R.string.back), Modifier.fillMaxWidth(), icon = G.BACK) { WearStore.hub.value = Hub.MENU } }
    }
}

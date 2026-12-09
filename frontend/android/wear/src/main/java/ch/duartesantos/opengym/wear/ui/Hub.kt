package ch.duartesantos.opengym.wear.ui

import androidx.activity.compose.BackHandler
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
import ch.duartesantos.opengym.wear.Hex
import ch.duartesantos.opengym.wear.Hub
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

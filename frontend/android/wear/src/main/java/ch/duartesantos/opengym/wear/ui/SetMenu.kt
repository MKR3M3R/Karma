package ch.duartesantos.opengym.wear.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import ch.duartesantos.opengym.wear.Entry
import ch.duartesantos.opengym.wear.R
import ch.duartesantos.opengym.wear.SessionCore
import ch.duartesantos.opengym.wear.WearStore

/**
 * The set menu (long press on the exercise's name): mark the set as a warm-up, a drop set or taken
 * to failure, add a set after it, or take it out. Only for a set that is not done yet and that the
 * phone can name by its id (SessionCore.editable); each choice goes to the phone as its own event
 * (addSet, removeSet, setKind) and waits in the outbox when the phone is away.
 */
@Composable
fun SetMenu(e: Entry, si: Int, onClose: () -> Unit) {
    val s by WearStore.state.collectAsState()
    // The row as it is now: a choice changes it under the menu.
    val row = s.workout?.entries?.firstOrNull { it.id == e.id }?.sets?.getOrNull(si) ?: run { onClose(); return }
    val editable = SessionCore.editable(e, si)
    val list = rememberTransformingLazyColumnState()
    TransformingLazyColumn(
        state = list, modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 12.dp, end = 12.dp, top = 30.dp, bottom = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        item { Quiet(stringResource(R.string.set_type), 13.sp, lines = 1) }
        item {
            RowButton(stringResource(R.string.warmup), Modifier.fillMaxWidth(), tint = if (row.warmup) Og.Warmup else Og.Text,
                icon = if (row.warmup) G.CHECK else null, enabled = editable) { WearStore.markCurrentSet(warmup = !row.warmup) }
        }
        item {
            RowButton(stringResource(R.string.drop_set), Modifier.fillMaxWidth(), tint = if (row.drop) LocalAccent.current.accent else Og.Text,
                icon = if (row.drop) G.CHECK else null, enabled = editable && !row.warmup) { WearStore.markCurrentSet(drop = !row.drop) }
        }
        item {
            RowButton(stringResource(R.string.to_failure), Modifier.fillMaxWidth(), tint = if (row.failure) LocalAccent.current.accent else Og.Text,
                icon = if (row.failure) G.CHECK else null, enabled = editable && !row.warmup) { WearStore.markCurrentSet(failure = !row.failure) }
        }
        item {
            RowButton(stringResource(R.string.add_set), Modifier.fillMaxWidth(), enabled = !row.sid.isNullOrEmpty() && e.sets.size < SessionCore.MAX_SETS) {
                WearStore.addSetAfterCurrent(); onClose()
            }
        }
        item {
            RowButton(stringResource(R.string.remove_set), Modifier.fillMaxWidth(), tint = Og.Red, enabled = editable && e.sets.size > 1) {
                WearStore.removeCurrentSet(); onClose()
            }
        }
        item { RowButton(stringResource(R.string.cancel), Modifier.fillMaxWidth(), onClick = onClose) }
    }
}

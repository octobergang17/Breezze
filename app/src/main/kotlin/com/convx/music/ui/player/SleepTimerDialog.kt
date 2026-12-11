/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.ui.player

import com.convx.music.ui.component.sf
import com.convx.music.ui.component.SymbolIcon
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.Slider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.window.DialogProperties
import com.convx.music.R
import com.convx.music.ui.ios.compat.AlertDialog
import com.convx.music.ui.ios.compat.AppTheme
import com.convx.music.ui.ios.compat.Icon
import com.convx.music.ui.ios.compat.Text
import com.convx.music.ui.ios.compat.TextButton
import com.convx.music.playback.SleepTimerChoices

@Composable
fun SleepTimerDialog(
    sleepTimerValue: Float,
    onSleepTimerValueChange: (Float) -> Unit,
    onConfirm: (minutes: Int) -> Unit,
    onEndOfSong: () -> Unit,
    onDismiss: () -> Unit,
) {
    val minutes = SleepTimerChoices.normalize(sleepTimerValue)
    AlertDialog(
        properties = DialogProperties(usePlatformDefaultWidth = false),
        onDismissRequest = onDismiss,
        icon = {
            SymbolIcon(symbol = sf("moon.fill"), contentDescription = null)
        },
        title = { Text(stringResource(R.string.sleep_timer)) },
        confirmButton = {
            TextButton(
                onClick = { onConfirm(minutes) },
            ) {
                Text(stringResource(android.R.string.ok))
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
            ) {
                Text(stringResource(android.R.string.cancel))
            }
        },
        text = {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = pluralStringResource(
                        R.plurals.minute,
                        minutes,
                        minutes
                    ),
                    style = AppTheme.typography.bodyLarge,
                )

                Slider(
                    value = SleepTimerChoices.fractionOf(minutes),
                    onValueChange = { onSleepTimerValueChange(SleepTimerChoices.minutesAt(it).toFloat()) },
                    valueRange = 0f..1f,
                    steps = SleepTimerChoices.MAX_MINUTES / SleepTimerChoices.STEP_MINUTES - 2,
                )

                OutlinedIconButton(
                    onClick = onEndOfSong,
                ) {
                    Text(stringResource(R.string.end_of_song))
                }
            }
        },
    )
}

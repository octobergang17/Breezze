package com.convx.music.designsystem

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import com.convx.music.designsystem.resources.Res
import com.convx.music.designsystem.resources.breezze_logo_white
import org.jetbrains.compose.resources.painterResource

@Composable
fun BreezzeWordmark() {
    Image(
        painter = painterResource(Res.drawable.breezze_logo_white),
        contentDescription = "Breezze",
        modifier = Modifier.size(width = 116.dp, height = 40.dp),
        alignment = Alignment.CenterStart,
        contentScale = ContentScale.Crop,
    )
}

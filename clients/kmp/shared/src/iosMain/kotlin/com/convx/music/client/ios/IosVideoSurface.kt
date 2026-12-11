@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.convx.music.client.ios

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import com.convx.music.client.ios.avplayercompat.convx_av_player_layer_is_ready
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.UIKitView
import platform.AVFoundation.AVPlayer
import platform.AVFoundation.AVPlayerLayer
import platform.CoreGraphics.CGRectMake
import platform.UIKit.UIColor
import platform.UIKit.UIView

@Composable
internal fun IosVideoSurface(
    player: AVPlayer,
    modifier: Modifier = Modifier,
    onReady: (() -> Unit)? = null,
) {
    var view by remember { mutableStateOf<VideoLayerView?>(null) }
    val readyCallback by rememberUpdatedState(onReady)
    UIKitView(
        factory = { VideoLayerView().also { if (onReady != null) view = it } },
        update = { it.bind(player) },
        onRelease = {
            it.bind(null)
            if (view === it) view = null
        },
        modifier = modifier,
    )
    // Require actual layer readiness in acceptance, not merely presentation size.
    // The normal playback path never polls the layer.
    if (onReady != null) {
        LaunchedEffect(player, view) {
            val target = view ?: return@LaunchedEffect
            while (!target.readyFor(player)) delay(100)
            readyCallback?.invoke()
        }
    }
}

private class VideoLayerView : UIView(frame = CGRectMake(0.0, 0.0, 1.0, 1.0)) {
    private val videoLayer = AVPlayerLayer()

    init {
        backgroundColor = UIColor.blackColor
        layer.addSublayer(videoLayer)
    }

    fun bind(player: AVPlayer?) {
        if (videoLayer.player !== player) videoLayer.player = player
    }

    fun readyFor(player: AVPlayer): Boolean =
        videoLayer.player === player && convx_av_player_layer_is_ready(videoLayer) != 0

    override fun layoutSubviews() {
        super.layoutSubviews()
        videoLayer.frame = bounds
    }
}

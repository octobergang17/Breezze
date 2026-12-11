@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.convx.music.client.ios

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.UIKitView
import com.convx.music.client.ios.avplayercompat.convx_av_player_layer_is_ready_for_player
import platform.AVFoundation.AVPlayer
import platform.AVFoundation.AVPlayerLayer
import platform.CoreGraphics.CGRectMake
import platform.UIKit.UIColor
import platform.UIKit.UIView

@Composable
internal fun IosVideoSurface(
    player: AVPlayer,
    modifier: Modifier = Modifier,
    onViewCreated: ((VideoLayerView) -> Unit)? = null,
) {
    UIKitView(
        factory = {
            VideoLayerView().also {
                it.bind(player)
                onViewCreated?.invoke(it)
            }
        },
        update = { it.bind(player) },
        onRelease = { it.release() },
        modifier = modifier,
    )
}

internal class VideoLayerView : UIView(frame = CGRectMake(0.0, 0.0, 1.0, 1.0)) {
    private val videoLayer = AVPlayerLayer()

    init {
        backgroundColor = UIColor.blackColor
        layer.addSublayer(videoLayer)
    }

    fun bind(player: AVPlayer) {
        if (videoLayer.superlayer != layer) layer.addSublayer(videoLayer)
        if (videoLayer.player != player) videoLayer.player = player
        videoLayer.frame = bounds
        setNeedsLayout()
    }

    override fun didMoveToWindow() {
        super.didMoveToWindow()
        if (window != null && videoLayer.player != null) {
            if (videoLayer.superlayer != layer) layer.addSublayer(videoLayer)
            videoLayer.frame = bounds
            setNeedsLayout()
        }
    }

    fun isReadyFor(player: AVPlayer): Boolean =
        window != null && convx_av_player_layer_is_ready_for_player(videoLayer, player) != 0

    val isReleased: Boolean
        get() = videoLayer.player == null && videoLayer.superlayer == null

    fun release() {
        videoLayer.player = null
        videoLayer.removeFromSuperlayer()
    }

    override fun layoutSubviews() {
        super.layoutSubviews()
        videoLayer.frame = bounds
    }
}

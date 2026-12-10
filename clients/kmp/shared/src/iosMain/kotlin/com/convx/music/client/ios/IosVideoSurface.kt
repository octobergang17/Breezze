@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.convx.music.client.ios

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.UIKitView
import platform.AVFoundation.AVPlayer
import platform.AVFoundation.AVPlayerLayer
import platform.CoreGraphics.CGRectMake
import platform.UIKit.UIColor
import platform.UIKit.UIView

@Composable
internal fun IosVideoSurface(player: AVPlayer, modifier: Modifier = Modifier) {
    UIKitView(
        factory = { VideoLayerView() },
        update = { it.bind(player) },
        onRelease = { it.bind(null) },
        modifier = modifier,
    )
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

    override fun layoutSubviews() {
        super.layoutSubviews()
        videoLayer.frame = bounds
    }
}

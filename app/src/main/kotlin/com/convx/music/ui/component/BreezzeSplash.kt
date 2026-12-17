package com.convx.music.ui.component

import android.animation.ValueAnimator
import android.view.animation.DecelerateInterpolator
import androidx.activity.ComponentActivity
import androidx.core.splashscreen.SplashScreen
import com.convx.music.constants.ReduceDynamicBlurKey
import com.convx.music.utils.dataStore
import com.convx.music.utils.get

internal fun SplashScreen.fadeIntoContent(activity: ComponentActivity) {
    if (!ValueAnimator.areAnimatorsEnabled() || activity.dataStore.get(ReduceDynamicBlurKey, false)) return
    setOnExitAnimationListener { splash ->
        splash.view.animate()
            .alpha(0f)
            .setDuration(160L)
            .setInterpolator(DecelerateInterpolator())
            .withEndAction(splash::remove)
            .start()
    }
}

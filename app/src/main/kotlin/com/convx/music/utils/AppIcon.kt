/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.utils

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import com.convx.music.R
import com.convx.music.WelcomeActivity

/**
 * Launcher icon aliases; one is enabled at a time and the selection is mirrored in DataStore.
 * [previewRes] is the foreground layer shown over [R.color.ic_launcher_tile] in the picker.
 */
enum class AppIcon(
    val id: String,
    val alias: String,
    @DrawableRes val previewRes: Int,
    @StringRes val labelRes: Int,
) {
    WHITE("white", ".LauncherWhite", R.drawable.breezze_launcher_white, R.string.app_icon_white),
    AZURE("azure", ".LauncherAzure", R.drawable.breezze_launcher_azure, R.string.app_icon_azure),
    SKY("sky", ".LauncherSky", R.drawable.breezze_launcher_sky, R.string.app_icon_sky),
    TEAL("teal", ".LauncherTeal", R.drawable.breezze_launcher_teal, R.string.app_icon_teal),
    SLATE("slate", ".LauncherSlate", R.drawable.breezze_launcher_slate, R.string.app_icon_slate),
    SILVER("silver", ".LauncherSilver", R.drawable.breezze_launcher_silver, R.string.app_icon_silver),
    PERIWINKLE(
        "periwinkle",
        ".LauncherPeriwinkle",
        R.drawable.breezze_launcher_periwinkle,
        R.string.app_icon_periwinkle,
    ),
    VIOLET("violet", ".LauncherViolet", R.drawable.breezze_launcher_violet, R.string.app_icon_violet),
    MIDNIGHT(
        "midnight",
        ".LauncherMidnight",
        R.drawable.breezze_launcher_midnight,
        R.string.app_icon_midnight,
    ),
    MAUVE("mauve", ".LauncherMauve", R.drawable.breezze_launcher_mauve, R.string.app_icon_mauve),
    ROSE("rose", ".LauncherRose", R.drawable.breezze_launcher_rose, R.string.app_icon_rose),
    COPPER("copper", ".LauncherCopper", R.drawable.breezze_launcher_copper, R.string.app_icon_copper),
    RUST("rust", ".LauncherRust", R.drawable.breezze_launcher_rust, R.string.app_icon_rust),
    ;

    companion object {
        val DEFAULT = WHITE

        fun fromId(id: String?): AppIcon = entries.firstOrNull { it.id == id } ?: DEFAULT

        /** Enables the new alias before disabling the old one, keeping a launcher entry active. */
        fun apply(context: Context, icon: AppIcon) {
            val pm = context.packageManager
            pm.setComponentEnabledSetting(
                componentFor(context, icon),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP,
            )
            for (otherIcon in entries) {
                if (otherIcon == icon) continue
                pm.setComponentEnabledSetting(
                    componentFor(context, otherIcon),
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP,
                )
            }
        }

        /** Aliases resolve against the namespace, which can differ from applicationId in debug builds. */
        private fun componentFor(context: Context, icon: AppIcon): ComponentName {
            val namespace = WelcomeActivity::class.java.name.substringBeforeLast('.')
            return ComponentName(context.packageName, namespace + icon.alias)
        }
    }
}

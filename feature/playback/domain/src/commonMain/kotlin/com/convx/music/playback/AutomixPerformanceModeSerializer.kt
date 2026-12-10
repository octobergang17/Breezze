package com.convx.music.playback

import com.music.bitchord.data.settings.AutomixPerformanceMode
import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder

/** Keep the imported enum byte-identical while storing its stable name in the shared JSON record. */
object AutomixPerformanceModeSerializer : KSerializer<AutomixPerformanceMode> {
    override val descriptor = PrimitiveSerialDescriptor("AutomixPerformanceMode", PrimitiveKind.STRING)
    override fun serialize(encoder: Encoder, value: AutomixPerformanceMode) = encoder.encodeString(value.name)
    override fun deserialize(decoder: Decoder): AutomixPerformanceMode {
        val name = decoder.decodeString()
        return AutomixPerformanceMode.entries.firstOrNull { it.name == name } ?: AutomixPerformanceMode.EFFICIENT
    }
}

package com.convx.music.playback

import com.music.bitchord.data.settings.AudioQuality
import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder

/** Persist the original BitChord enum name without changing its source file. */
object AudioQualitySerializer : KSerializer<AudioQuality> {
    override val descriptor = PrimitiveSerialDescriptor("BitChordAudioQuality", PrimitiveKind.STRING)
    override fun serialize(encoder: Encoder, value: AudioQuality) = encoder.encodeString(value.name)
    override fun deserialize(decoder: Decoder): AudioQuality {
        val name = decoder.decodeString()
        return AudioQuality.entries.firstOrNull { it.name == name } ?: AudioQuality.LOSSLESS
    }
}

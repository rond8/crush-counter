package com.rdosio.crushcounter.whisper

import org.json.JSONObject

data class Track(
    val trackId: Long,
    val trackName: String,
    val artistName: String,
    val artworkUrl100: String,
    val previewUrl: String
) {
    companion object {
        fun fromJson(json: JSONObject): Track {
            return Track(
                trackId = json.optLong("trackId", 0L),
                trackName = json.optString("trackName", "Unknown Title"),
                artistName = json.optString("artistName", "Unknown Artist"),
                artworkUrl100 = json.optString("artworkUrl100", ""),
                previewUrl = json.optString("previewUrl", "")
            )
        }
    }
}

data class AttachedMusic(
    val title: String,
    val artist: String,
    val artworkUrl: String,
    val previewUrl: String,
    val startMs: Long,
    val durationMs: Long = 30000L
)

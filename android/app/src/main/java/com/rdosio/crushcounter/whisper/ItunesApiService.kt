package com.rdosio.crushcounter.whisper

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class ItunesApiService {
    suspend fun searchMusic(query: String, limit: Int = 10): List<Track> = withContext(Dispatchers.IO) {
        val encodedQuery = URLEncoder.encode(query.trim(), "UTF-8")
        val urlString = "https://itunes.apple.com/search?term=$encodedQuery&media=music&limit=$limit"
        val url = URL(urlString)

        val connection = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8000
            readTimeout = 8000
            doInput = true
        }

        try {
            if (connection.responseCode == HttpURLConnection.HTTP_OK) {
                val jsonString = connection.inputStream.bufferedReader().use { it.readText() }
                val rootObj = JSONObject(jsonString)
                val resultsArray = rootObj.optJSONArray("results") ?: return@withContext emptyList()

                val tracks = mutableListOf<Track>()
                for (i in 0 until resultsArray.length()) {
                    val item = resultsArray.getJSONObject(i)
                    val track = Track.fromJson(item)
                    if (track.previewUrl.isNotEmpty()) {
                        tracks.add(track)
                    }
                }
                tracks
            } else {
                emptyList()
            }
        } finally {
            connection.disconnect()
        }
    }
}

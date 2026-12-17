package com.rdosio.crushcounter.whisper

class MusicRepository(private val apiService: ItunesApiService = ItunesApiService()) {

    /**
     * Search iTunes Music API for tracks.
     * Note: We DO NOT download or cache the mp3 file locally, only stream the previewUrl directly.
     */
    suspend fun searchTracks(query: String): Result<List<Track>> {
        if (query.isBlank()) {
            return Result.success(emptyList())
        }
        return try {
            val tracks = apiService.searchMusic(query, limit = 10)
            Result.success(tracks)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}

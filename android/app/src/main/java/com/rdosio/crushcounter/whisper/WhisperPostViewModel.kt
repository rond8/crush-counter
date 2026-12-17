package com.rdosio.crushcounter.whisper

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed class MusicSearchState {
    object Idle : MusicSearchState()
    object Loading : MusicSearchState()
    data class Success(val tracks: List<Track>) : MusicSearchState()
    object Empty : MusicSearchState()
    data class Error(val message: String) : MusicSearchState()
}

class WhisperPostViewModel(
    application: Application,
    private val repository: MusicRepository = MusicRepository()
) : AndroidViewModel(application) {

    private val viewModelScope = CoroutineScope(Dispatchers.Main + SupervisorJob())

    val playerHelper = ExoPlayerHelper(application.applicationContext)

    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _searchState = MutableStateFlow<MusicSearchState>(MusicSearchState.Idle)
    val searchState: StateFlow<MusicSearchState> = _searchState.asStateFlow()

    private val _playingTrackId = MutableStateFlow<Long?>(null)
    val playingTrackId: StateFlow<Long?> = _playingTrackId.asStateFlow()

    private val _selectedStartMsMap = MutableStateFlow<Map<Long, Long>>(emptyMap())
    val selectedStartMsMap: StateFlow<Map<Long, Long>> = _selectedStartMsMap.asStateFlow()

    private val _attachedMusic = MutableStateFlow<AttachedMusic?>(null)
    val attachedMusic: StateFlow<AttachedMusic?> = _attachedMusic.asStateFlow()

    private var searchJob: Job? = null

    fun onSearchQueryChanged(newQuery: String) {
        _searchQuery.value = newQuery
        searchJob?.cancel()

        if (newQuery.isBlank()) {
            _searchState.value = MusicSearchState.Idle
            return
        }

        searchJob = viewModelScope.launch {
            delay(300) // Debounce input
            _searchState.value = MusicSearchState.Loading
            repository.searchTracks(newQuery).fold(
                onSuccess = { tracks ->
                    if (tracks.isEmpty()) {
                        _searchState.value = MusicSearchState.Empty
                    } else {
                        _searchState.value = MusicSearchState.Success(tracks)
                    }
                },
                onFailure = { error ->
                    _searchState.value = MusicSearchState.Error(error.message ?: "Failed to search music")
                }
            )
        }
    }

    fun playTrackPreview(track: Track) {
        val startMs = _selectedStartMsMap.value[track.trackId] ?: 0L
        if (_playingTrackId.value == track.trackId) {
            // Stop if already playing
            playerHelper.stop()
            _playingTrackId.value = null
        } else {
            _playingTrackId.value = track.trackId
            playerHelper.playPreview(
                previewUrl = track.previewUrl,
                startMs = startMs,
                durationMs = 30000L, // iTunes preview clip duration
                onPlaybackEnd = {
                    _playingTrackId.value = null
                }
            )
        }
    }

    fun updateTrackStartMs(trackId: Long, startMs: Long) {
        val current = _selectedStartMsMap.value.toMutableMap()
        current[trackId] = startMs
        _selectedStartMsMap.value = current
    }

    fun attachMusic(track: Track): AttachedMusic {
        val startMs = _selectedStartMsMap.value[track.trackId] ?: 0L
        val music = AttachedMusic(
            title = track.trackName,
            artist = track.artistName,
            artworkUrl = track.artworkUrl100,
            previewUrl = track.previewUrl,
            startMs = startMs,
            durationMs = 30000L
        )
        _attachedMusic.value = music
        playerHelper.stop()
        _playingTrackId.value = null
        return music
    }

    fun removeAttachedMusic() {
        _attachedMusic.value = null
    }

    override fun onCleared() {
        super.onCleared()
        playerHelper.release()
        viewModelScope.cancel()
    }
}

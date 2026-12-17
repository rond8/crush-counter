package com.rdosio.crushcounter.whisper

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper

/**
 * ExoPlayer / MediaPlayer Helper for streaming iTunes 30s music previews.
 * Streams directly from the previewUrl without saving to local storage.
 */
class ExoPlayerHelper(private val context: Context) {

    private var mediaPlayer: MediaPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private var stopRunnable: Runnable? = null

    var currentPlayingUrl: String? = null
        private set

    var isPlaying: Boolean = false
        private set

    fun playPreview(
        previewUrl: String,
        startMs: Long = 0L,
        durationMs: Long = 30000L,
        onPlaybackEnd: (() -> Unit)? = null
    ) {
        stop()

        try {
            val player = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .build()
                )
                setDataSource(previewUrl)
                setOnPreparedListener { mp ->
                    if (startMs > 0 && startMs < mp.duration) {
                        mp.seekTo(startMs.toInt())
                    }
                    mp.start()
                    this@ExoPlayerHelper.isPlaying = true
                    this@ExoPlayerHelper.currentPlayingUrl = previewUrl

                    // Auto-stop after the requested clip duration.
                    stopRunnable = Runnable {
                        stop()
                        onPlaybackEnd?.invoke()
                    }
                    handler.postDelayed(stopRunnable!!, durationMs)
                }
                setOnCompletionListener {
                    stop()
                    onPlaybackEnd?.invoke()
                }
                setOnErrorListener { _, _, _ ->
                    stop()
                    onPlaybackEnd?.invoke()
                    true
                }
                prepareAsync()
            }
            mediaPlayer = player
        } catch (e: Exception) {
            e.printStackTrace()
            stop()
            onPlaybackEnd?.invoke()
        }
    }

    fun stop() {
        stopRunnable?.let { handler.removeCallbacks(it) }
        stopRunnable = null

        mediaPlayer?.let { mp ->
            try {
                if (mp.isPlaying) {
                    mp.stop()
                }
                mp.release()
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
        mediaPlayer = null
        isPlaying = false
        currentPlayingUrl = null
    }

    fun release() {
        stop()
    }
}

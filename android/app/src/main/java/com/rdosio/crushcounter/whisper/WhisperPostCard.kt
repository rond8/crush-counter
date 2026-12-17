package com.rdosio.crushcounter.whisper

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage

data class Post(
    val id: String,
    val authorUsername: String,
    val isAnonymous: Boolean,
    val body: String,
    val color: String,
    val createdAt: String,
    val attachedMusic: AttachedMusic? = null
)

@Composable
fun WhisperPostCard(
    post: Post,
    onLikeClick: () -> Unit = {},
    onCommentClick: () -> Unit = {}
) {
    val context = LocalContext.current
    val playerHelper = remember { ExoPlayerHelper(context) }
    var isPlayingMusic by remember { mutableStateOf(false) }

    DisposableEffect(post.id) {
        onDispose {
            playerHelper.release()
        }
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E293B)),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            // Header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = if (post.isAnonymous) "Stranger" else "@${post.authorUsername}",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
            }

            // Post body
            Text(
                text = post.body,
                color = Color(0xFFF8FAFC),
                fontSize = 15.sp,
                modifier = Modifier.padding(vertical = 8.dp)
            )

            // Music Bubble (Instagram Notes style)
            val music = post.attachedMusic
            if (music != null) {
                MusicBubble(
                    music = music,
                    isPlaying = isPlayingMusic,
                    onTogglePlay = {
                        if (isPlayingMusic) {
                            playerHelper.stop()
                            isPlayingMusic = false
                        } else {
                            isPlayingMusic = true
                            playerHelper.playPreview(
                                previewUrl = music.previewUrl,
                                startMs = music.startMs,
                                durationMs = 30000L,
                                onPlaybackEnd = {
                                    isPlayingMusic = false
                                }
                            )
                        }
                    }
                )
            }
        }
    }
}

@Composable
fun MusicBubble(
    music: AttachedMusic,
    isPlaying: Boolean,
    onTogglePlay: () -> Unit
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(Color(0xFF8B5CF6).copy(alpha = 0.2f))
            .clickable { onTogglePlay() }
            .padding(horizontal = 12.dp, vertical = 8.dp)
    ) {
        if (music.artworkUrl.isNotEmpty()) {
            AsyncImage(
                model = music.artworkUrl,
                contentDescription = music.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
            )
        } else {
            Card(
                shape = CircleShape,
                colors = CardDefaults.cardColors(containerColor = Color(0xFFEC4899)),
                modifier = Modifier.size(36.dp)
            ) {
                Icon(
                    Icons.Default.MusicNote,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier
                        .padding(8.dp)
                        .size(20.dp)
                )
            }
        }

        Spacer(modifier = Modifier.width(10.dp))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "${music.title} - ${music.artist}",
                color = Color.White,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = "🎵 iTunes Preview (30s clip)",
                color = Color(0xFFA5B4FC),
                fontSize = 11.sp
            )
        }

        IconButton(
            onClick = onTogglePlay,
            modifier = Modifier
                .background(Color(0xFFEC4899), CircleShape)
                .size(32.dp)
        ) {
            Icon(
                imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                contentDescription = if (isPlaying) "Pause" else "Play",
                tint = Color.White,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}

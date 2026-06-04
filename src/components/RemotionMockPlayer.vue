<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { usePlaybackStore } from '../stores/playback'
import { useLyricsStore } from '../stores/lyrics'
import { useRhymeGroupsStore } from '../stores/rhymeGroups'
import { mountRemotionPlayer, unmountRemotionPlayer, seekRemotionPlayer } from './RemotionPlayerBridge'
import { Play, Pause, RotateCcw, Repeat, Zap } from '@lucide/vue'

const playbackStore = usePlaybackStore()
const lyricsStore = useLyricsStore()
const groupsStore = useRhymeGroupsStore()

// Local config
const isPulseSyncEnabled = ref(true)
const playerContainerRef = ref<HTMLElement | null>(null)

// Format seconds into mm:ss
function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 100)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`
}

// Drive React player mounts and state sync
function updatePlayer() {
  if (!playerContainerRef.value) return
  
  mountRemotionPlayer(playerContainerRef.value, {
    lines: lyricsStore.lines,
    words: lyricsStore.words,
    groups: groupsStore.groups,
    activeHighlightGroupId: groupsStore.activeHighlightGroupId,
    isPulseSyncEnabled: isPulseSyncEnabled.value,
    duration: playbackStore.duration,
    isPlaying: playbackStore.isPlaying,
    playbackSpeed: playbackStore.playbackSpeed,
    isLooping: playbackStore.isLooping,
    songTitle: lyricsStore.songTitle,
    artistName: lyricsStore.artistName,
    coverUrl: lyricsStore.coverUrl,
    audioUrl: playbackStore.audioUrl,
    onTimeUpdate: (frame) => {
      const time = frame / 30
      if (Math.abs(playbackStore.currentTime - time) > 0.05) {
        playbackStore.seek(time)
      }
    },
    onPlay: () => {
      if (!playbackStore.isPlaying) playbackStore.play()
    },
    onPause: () => {
      if (playbackStore.isPlaying) playbackStore.pause()
    }
  })
}

// Watch all reactive variables to trigger React VirtualDOM re-renders
watch(
  [
    () => lyricsStore.lines,
    () => lyricsStore.words,
    () => groupsStore.groups,
    () => groupsStore.activeHighlightGroupId,
    () => isPulseSyncEnabled.value,
    () => playbackStore.duration,
    () => playbackStore.isPlaying,
    () => playbackStore.playbackSpeed,
    () => playbackStore.isLooping,
    () => lyricsStore.songTitle,
    () => lyricsStore.artistName,
    () => lyricsStore.coverUrl,
    () => playbackStore.audioUrl
  ],
  () => {
    updatePlayer()
  },
  { deep: true }
)

// Imperatively seek the Remotion Player when currentTime changes (scrubbing/seeking)
watch(
  () => playbackStore.currentTime,
  (newTime) => {
    seekRemotionPlayer(newTime)
  }
)

onMounted(() => {
  // Stagger mounting slightly to ensure DOM ref is fully laid out
  setTimeout(updatePlayer, 50)
})

onUnmounted(() => {
  unmountRemotionPlayer()
})
</script>

<template>
  <div class="flex h-full flex-col bg-darkCard border border-darkBorder rounded-lg overflow-hidden select-none">
    
    <!-- Header Screen Info -->
    <div class="flex items-center justify-between bg-darkHeader border-b border-darkBorder px-4 py-2">
      <div class="flex items-center gap-2">
        <div class="h-2 w-2 rounded-full" :class="playbackStore.isPlaying ? 'bg-red-500 animate-pulse' : 'bg-yellow-500'"></div>
        <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Remotion Render Monitor</span>
      </div>
      <div class="flex items-center gap-3">
        <!-- Pulse sync setting -->
        <button
          @click="isPulseSyncEnabled = !isPulseSyncEnabled"
          :class="[
            'flex items-center gap-1 text-[11px] font-bold uppercase px-2 py-1 rounded transition border',
            isPulseSyncEnabled 
              ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-400' 
              : 'border-[#222238] bg-[#0c0c14] text-slate-500'
          ]"
          title="Toggle synced pulsing for words in the active group"
        >
          <Zap class="h-3 w-3" />
          <span>Pulse Sync</span>
        </button>
        <span class="text-xs font-mono bg-darkBg px-2 py-0.5 border border-darkBorder rounded text-indigo-400">
          REMOTION_ACTIVE_RENDERER
        </span>
      </div>
    </div>

    <!-- Active Video Canvas Screen -->
    <div
      class="relative flex-1 bg-black overflow-hidden flex items-center justify-center border-b border-darkBorder p-4"
    >
      <!-- Vertical aspect ratio container for Reels (1080x1920 scaled) -->
      <div
        ref="playerContainerRef"
        class="w-full max-w-full aspect-[9/16] bg-black shadow-2xl border border-[#181824] overflow-hidden flex items-center justify-center"
        style="max-height: 100%; height: 100%; width: auto;"
      >
        <!-- React Remotion player root mounts here -->
      </div>
    </div>

    <!-- Global Seekbar Slider -->
    <div class="bg-darkHeader border-b border-darkBorder px-4 pt-3 pb-1 select-none">
      <input
        type="range"
        min="0"
        :max="playbackStore.duration"
        step="0.05"
        :value="playbackStore.currentTime"
        @input="e => playbackStore.seek(parseFloat((e.target as HTMLInputElement).value))"
        class="w-full h-1 bg-[#1a1a2e] rounded-lg appearance-none cursor-pointer accent-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/50 hover:bg-[#222238] transition"
      />
    </div>

    <!-- Controls Bar -->
    <div class="bg-darkHeader px-4 py-3 flex flex-wrap items-center justify-between gap-4">
      
      <!-- Left side: Playback Actions -->
      <div class="flex items-center gap-2">
        <button
          @click="playbackStore.togglePlay"
          class="flex h-10 w-10 items-center justify-center rounded-full text-black transition bg-cyan-400 hover:bg-cyan-300 hover:scale-105 active:scale-95"
        >
          <Pause v-if="playbackStore.isPlaying" class="h-5 w-5 fill-black" />
          <Play v-else class="h-5 w-5 fill-black pl-0.5" />
        </button>
        <button
          @click="playbackStore.seek(0)"
          class="flex h-8 w-8 items-center justify-center rounded border border-darkBorder bg-darkBg text-slate-400 hover:text-slate-200 hover:bg-[#181824] transition"
          title="Restart Playback"
        >
          <RotateCcw class="h-4 w-4" />
        </button>
      </div>

      <!-- Center: Scrubber timings -->
      <div class="flex items-center gap-3 text-xs font-mono text-slate-400">
        <span class="text-emerald-400 font-bold bg-[#0f1710] border border-emerald-950 px-2 py-0.5 rounded">
          {{ formatTime(playbackStore.currentTime) }}
        </span>
        <span class="text-slate-600">/</span>
        <span class="text-slate-400">
          {{ formatTime(playbackStore.duration) }}
        </span>
      </div>

      <!-- Right Side: Loop & Speed controls -->
      <div class="flex items-center gap-3">
        <!-- Loop Toggle -->
        <button
          @click="playbackStore.isLooping = !playbackStore.isLooping"
          :class="[
            'flex h-8 w-8 items-center justify-center rounded border transition',
            playbackStore.isLooping 
              ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400' 
              : 'border-darkBorder bg-darkBg text-slate-500 hover:text-slate-300'
          ]"
          title="Toggle Looping"
        >
          <Repeat class="h-4 w-4" />
        </button>

        <!-- Speed Dropdown -->
        <div class="flex items-center gap-1.5">
          <span class="text-[10px] uppercase font-bold tracking-wider text-slate-500">Speed</span>
          <select
            :value="playbackStore.playbackSpeed"
            @change="e => playbackStore.setSpeed(parseFloat((e.target as HTMLSelectElement).value))"
            class="bg-darkBg border border-darkBorder text-slate-300 text-xs font-mono rounded px-2 py-1 focus:outline-none focus:border-cyan-400"
          >
            <option value="0.25">0.25x</option>
            <option value="0.5">0.50x</option>
            <option value="0.75">0.75x</option>
            <option value="1">1.00x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.50x</option>
            <option value="2">2.00x</option>
          </select>
        </div>
      </div>

    </div>

  </div>
</template>

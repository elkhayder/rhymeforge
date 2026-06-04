import { defineStore } from 'pinia'
import { ref } from 'vue'

export const usePlaybackStore = defineStore('playback', () => {
  const isPlaying = ref(false)
  const currentTime = ref(0)
  const duration = ref(30) // default 30s before LRC loading
  const playbackSpeed = ref(1.0)
  const isLooping = ref(false)
  const audioUrl = ref('')

  function play() {
    isPlaying.value = true
  }

  function pause() {
    isPlaying.value = false
  }

  function togglePlay() {
    isPlaying.value = !isPlaying.value
  }

  function seek(time: number) {
    currentTime.value = Math.max(0, Math.min(time, duration.value))
  }

  function setSpeed(speed: number) {
    playbackSpeed.value = speed
  }

  function setDuration(val: number) {
    duration.value = val
  }

  function setAudioUrl(url: string) {
    audioUrl.value = url
  }

  return {
    isPlaying,
    currentTime,
    duration,
    playbackSpeed,
    isLooping,
    audioUrl,
    play,
    pause,
    togglePlay,
    seek,
    setSpeed,
    setDuration,
    setAudioUrl,
  }
})

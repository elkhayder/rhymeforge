/** @jsxImportSource react */
import React from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { Player } from '@remotion/player'
import type { PlayerRef } from '@remotion/player'
import { VideoComposition } from '../remotion/VideoComposition'

interface RenderProps {
  lines: any[]
  words: any[]
  groups: any[]
  activeHighlightGroupId: string | null
  isPulseSyncEnabled: boolean
  duration: number
  isPlaying: boolean
  playbackSpeed: number
  isLooping: boolean
  songTitle: string
  artistName: string
  coverUrl: string
  audioUrl: string
  onTimeUpdate: (frame: number) => void
  onPlay: () => void
  onPause: () => void
}

let root: Root | null = null
let playerRef: { current: PlayerRef | null } = { current: null }

export function seekRemotionPlayer(time: number) {
  if (playerRef.current) {
    const currentFrame = playerRef.current.getCurrentFrame()
    const targetFrame = Math.round(time * 30)
    const isPlaying = playerRef.current.isPlaying()
    const threshold = isPlaying ? 15 : 1
    if (Math.abs(currentFrame - targetFrame) > threshold) {
      playerRef.current.seekTo(targetFrame)
    }
  }
}

const AppWrapper: React.FC<{ props: RenderProps }> = ({ props }) => {
  const internalRef = React.useRef<PlayerRef | null>(null)
  
  React.useEffect(() => {
    if (internalRef.current) {
      playerRef.current = internalRef.current
      
      // Listen to playback frame ticks to sync timeline playhead in Vue
      const handleTimeUpdate = () => {
        if (internalRef.current) {
          const frame = internalRef.current.getCurrentFrame()
          props.onTimeUpdate(frame)
        }
      }
      
      const handlePlay = () => props.onPlay()
      const handlePause = () => props.onPause()

      internalRef.current.addEventListener('timeupdate', handleTimeUpdate)
      internalRef.current.addEventListener('play', handlePlay)
      internalRef.current.addEventListener('pause', handlePause)

      return () => {
        if (internalRef.current) {
          internalRef.current.removeEventListener('timeupdate', handleTimeUpdate)
          internalRef.current.removeEventListener('play', handlePlay)
          internalRef.current.removeEventListener('pause', handlePause)
        }
      }
    }
  }, [props.onTimeUpdate, props.onPlay, props.onPause])

  // Sync play/pause states from Vue playbackStore
  React.useEffect(() => {
    if (playerRef.current) {
      const isCurrentlyPlaying = playerRef.current.isPlaying()
      if (props.isPlaying && !isCurrentlyPlaying) {
        playerRef.current.play()
      } else if (!props.isPlaying && isCurrentlyPlaying) {
        playerRef.current.pause()
      }
    }
  }, [props.isPlaying])

  const durationInFrames = Math.max(30, Math.ceil(props.duration * 30))

  return (
    <Player
      ref={internalRef}
      component={VideoComposition}
      inputProps={{
        lines: props.lines,
        words: props.words,
        groups: props.groups,
        activeHighlightGroupId: props.activeHighlightGroupId,
        isPulseSyncEnabled: props.isPulseSyncEnabled,
        songTitle: props.songTitle,
        artistName: props.artistName,
        coverUrl: props.coverUrl,
        audioUrl: props.audioUrl
      }}
      durationInFrames={durationInFrames}
      fps={30}
      compositionWidth={1080}
      compositionHeight={1920}
      style={{
        width: '100%',
        height: '100%',
        backgroundColor: '#000000',
      }}
      loop={props.isLooping}
      playbackRate={props.playbackSpeed} // Reactive prop binding for playback speed
      controls={false} // Hidden controls since we drive them via Vue store
    />
  )
}

export function mountRemotionPlayer(
  container: HTMLElement,
  props: RenderProps
) {
  if (!root) {
    root = createRoot(container)
  }

  root.render(<AppWrapper props={props} />)
}

export function unmountRemotionPlayer() {
  if (root) {
    root.unmount()
    root = null
    playerRef.current = null
  }
}

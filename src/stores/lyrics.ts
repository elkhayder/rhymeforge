import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { usePlaybackStore } from './playback'
import { parseLrc } from '../utils/lrcParser'
import { saveAsset, getAsset, deleteAsset } from '../utils/db'

export interface LrcLine {
  timestamp: number // seconds
  text: string
}

export interface WordToken {
  id: string
  lineIndex: number
  wordIndex: number
  word: string
  groupId: string | null
  highlightStyle: 'fill' | 'underline' | 'glow' | 'box'
  intensity: number // 0–1
  timeOffset: number // in seconds from the line start timestamp
  noSpaceAfter?: boolean // glue flag
}

const DEFAULT_LRC = `[00:01.00] RhymeForge forge the beats and hit the rhyme
[00:04.50] Synced up lyrics ticking down the line
[00:08.00] Electric blue and acid green inline
[00:11.50] Visualizing flows ahead of time
[00:15.00] Custom canvas glowing through the spine
[00:18.50] Toggle speed and scrubber starts to climb
[00:22.00] Reordering the sidebar color prime
[00:25.50] Export the scheme and drop it on the dime`

export const useLyricsStore = defineStore('lyrics', () => {
  const playbackStore = usePlaybackStore()
  
  const rawLrc = ref(DEFAULT_LRC)
  const lines = ref<LrcLine[]>([])
  const words = ref<WordToken[]>([])
  
  // Track Metadata
  const songTitle = ref('Forge The Flow')
  const artistName = ref('ForgeMaster')
  const coverUrl = ref('') // Base64 cover data URL
  
  // Project Management
  const activeProjectId = ref('default-track')
  const projectList = ref<any[]>([])
  
  // History stacks for undo/redo
  const historyPast = ref<string[]>([])
  const historyFuture = ref<string[]>([])

  // Computes active lyric line index based on playhead position
  const activeLineIndex = computed(() => {
    const time = playbackStore.currentTime
    if (lines.value.length === 0) return 0
    
    let index = 0
    for (let i = 0; i < lines.value.length; i++) {
      if (lines.value[i].timestamp <= time) {
        index = i
      } else {
        break
      }
    }
    return index
  })

  // Parse LRC into tokenized structures
  function importLrc(lrcText: string) {
    rawLrc.value = lrcText
    const parsedLines = parseLrc(lrcText)
    lines.value = parsedLines

    // Tokenize word-by-word
    const newWords: WordToken[] = []
    parsedLines.forEach((line, lineIdx) => {
      const splitWords = line.text.split(/\s+/)
      splitWords.forEach((word, wordIdx) => {
        if (word.trim()) {
          newWords.push({
            id: 'token-' + Math.random().toString(36).substring(2, 9),
            lineIndex: lineIdx,
            wordIndex: wordIdx,
            word: word.trim(),
            groupId: null,
            highlightStyle: 'fill',
            intensity: 1.0,
            timeOffset: 0
          })
        }
      })
    })
    
    words.value = newWords
    
    // Clear history on new import
    historyPast.value = []
    historyFuture.value = []

    // Adjust playback duration based on last lyric line timestamp + buffer
    if (parsedLines.length > 0) {
      const lastTime = parsedLines[parsedLines.length - 1].timestamp
      playbackStore.setDuration(lastTime + 5)
    } else {
      playbackStore.setDuration(30)
    }

    // Persist to IndexedDB
    saveAsset('lrc', lrcText)
    saveAsset('words', JSON.stringify(newWords))
  }

  // Pre-load default LRC with pre-annotated rhyming words
  function loadDefaults() {
    importLrc(DEFAULT_LRC)
    songTitle.value = 'Forge The Flow'
    artistName.value = 'ForgeMaster'
    coverUrl.value = '' // Clear on load
    
    // Setup pre-annotations for the ending -ime / -ine sound (Cyan group)
    // and internal rhymes (Green and Coral)
    words.value = words.value.map(w => {
      const cleanWord = w.word.toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g,"")
      
      // -ime / -ine endings -> Cyan group
      if (['rhyme', 'line', 'inline', 'time', 'spine', 'climb', 'prime', 'dime'].includes(cleanWord)) {
        return { ...w, groupId: 'cyan', highlightStyle: 'glow', intensity: 1.0 }
      }
      // forge / flows -> Green group
      if (['forge', 'flows'].includes(cleanWord)) {
        return { ...w, groupId: 'green', highlightStyle: 'fill', intensity: 0.9 }
      }
      // beats / glowing -> Coral group
      if (['beats', 'glowing'].includes(cleanWord)) {
        return { ...w, groupId: 'coral', highlightStyle: 'box', intensity: 1.0 }
      }
      
      return w
    })
    
    // Set initial duration
    playbackStore.setDuration(30)
  }

  // Save state snapshot for undo/redo
  function saveHistory() {
    historyPast.value.push(JSON.stringify(words.value))
    historyFuture.value = [] // clear redo stack on new action
    if (historyPast.value.length > 100) {
      historyPast.value.shift()
    }
    saveAsset('words', JSON.stringify(words.value))
  }

  function undo() {
    if (historyPast.value.length === 0) return
    historyFuture.value.push(JSON.stringify(words.value))
    const prev = historyPast.value.pop()!
    words.value = JSON.parse(prev)
  }

  // Re-redo
  function redo() {
    if (historyFuture.value.length === 0) return
    historyPast.value.push(JSON.stringify(words.value))
    const next = historyFuture.value.pop()!
    words.value = JSON.parse(next)
  }

  // Update annotation on a selection of word tokens by ID
  function annotateWords(
    tokenIds: string[],
    groupId: string | null,
    highlightStyle: 'fill' | 'underline' | 'glow' | 'box',
    intensity: number
  ) {
    saveHistory()
    
    words.value = words.value.map(w => {
      if (tokenIds.includes(w.id)) {
        return {
          ...w,
          groupId,
          highlightStyle,
          intensity
        }
      }
      return w
    })
  }

  // Clear annotations from a selection by ID
  function clearAnnotations(tokenIds: string[]) {
    saveHistory()
    words.value = words.value.map(w => {
      if (tokenIds.includes(w.id)) {
        return {
          ...w,
          groupId: null,
          highlightStyle: 'fill',
          intensity: 1.0
        }
      }
      return w
    })
  }

  // Split a word token into multiple parts
  function splitWordToken(tokenId: string, splitParts: string[]) {
    saveHistory()
    
    const targetIdx = words.value.findIndex(w => w.id === tokenId)
    if (targetIdx === -1) return

    const targetToken = words.value[targetIdx]
    const { lineIndex, wordIndex, timeOffset, groupId, highlightStyle, intensity, noSpaceAfter } = targetToken

    // Create the replacement tokens
    const newTokens: WordToken[] = splitParts.map((part, idx) => {
      const isLast = idx === splitParts.length - 1
      return {
        id: 'token-' + Math.random().toString(36).substring(2, 9),
        lineIndex,
        wordIndex: wordIndex + idx,
        word: part,
        groupId,
        highlightStyle,
        intensity,
        timeOffset: timeOffset + idx * 0.25,
        noSpaceAfter: isLast ? noSpaceAfter : true
      }
    })

    // Shift word index of subsequent words on the same line
    words.value.forEach(w => {
      if (w.lineIndex === lineIndex && w.wordIndex > wordIndex) {
        w.wordIndex += (splitParts.length - 1)
      }
    })

    // Insert the new tokens in place of the old one
    words.value.splice(targetIdx, 1, ...newTokens)
  }

  // Update time offset for a single token
  function updateWordTimeOffset(tokenId: string, offset: number) {
    saveHistory()
    const word = words.value.find(w => w.id === tokenId)
    if (word) {
      word.timeOffset = Math.max(0, offset)
    }
  }

  // Update a lyric line's start timestamp
  function updateLineTimestamp(lineIndex: number, newTimestamp: number) {
    saveHistory()
    if (lines.value[lineIndex]) {
      lines.value[lineIndex].timestamp = Math.max(0, newTimestamp)
      
      const oldLines = [...lines.value]
      // Sort chronologically
      lines.value.sort((a, b) => a.timestamp - b.timestamp)

      // Re-map word tokens' lineIndex properties to match the new sorted order
      const lineMap = new Map<number, number>()
      oldLines.forEach((oldLine, oldIdx) => {
        const newIdx = lines.value.findIndex(l => l === oldLine)
        lineMap.set(oldIdx, newIdx)
      })

      words.value = words.value.map(w => ({
        ...w,
        lineIndex: lineMap.get(w.lineIndex) ?? w.lineIndex
      }))
    }
  }

  // Clean-up annotations when a group is deleted
  function handleGroupDeleted(groupId: string) {
    saveHistory()
    words.value = words.value.map(w => {
      if (w.groupId === groupId) {
        return { ...w, groupId: null }
      }
      return w
    })
  }

  // Export full project JSON state
  function exportState() {
    return JSON.stringify({
      lrc: rawLrc.value,
      words: words.value,
      songTitle: songTitle.value,
      artistName: artistName.value,
      coverUrl: coverUrl.value,
      version: '1.0'
    }, null, 2)
  }

  // Import full project JSON state
  function importState(jsonText: string) {
    try {
      const parsed = JSON.parse(jsonText)
      if (parsed.lrc) {
        importLrc(parsed.lrc)
      }
      if (parsed.words) {
        words.value = parsed.words
      }
      if (parsed.songTitle) {
        songTitle.value = parsed.songTitle
      }
      if (parsed.artistName) {
        artistName.value = parsed.artistName
      }
      if (parsed.coverUrl) {
        coverUrl.value = parsed.coverUrl
      }
      historyPast.value = []
      historyFuture.value = []
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

  async function updateProjectMetadata() {
    try {
      const list = await getAsset('projectList') || []
      const existingIdx = list.findIndex((p: any) => p.trackId === activeProjectId.value)
      const metadata = {
        trackId: activeProjectId.value,
        songTitle: songTitle.value,
        artistName: artistName.value,
        updatedAt: Date.now()
      }
      if (existingIdx !== -1) {
        list[existingIdx] = metadata
      } else {
        list.push(metadata)
      }
      projectList.value = list
      await saveAsset('projectList', list)
    } catch (e) {
      console.error(e)
    }
  }

  async function loadProjectList() {
    const list = await getAsset('projectList')
    projectList.value = list || []
  }

  async function createNewProject(trackId: string) {
    activeProjectId.value = trackId
    await saveAsset('lastActiveProjectId', trackId)
    
    songTitle.value = 'New Track'
    artistName.value = 'Unknown Artist'
    
    if (coverUrl.value.startsWith('blob:')) {
      URL.revokeObjectURL(coverUrl.value)
    }
    coverUrl.value = ''
    
    if (playbackStore.audioUrl.startsWith('blob:')) {
      URL.revokeObjectURL(playbackStore.audioUrl)
    }
    playbackStore.setAudioUrl('')
    
    rawLrc.value = ''
    lines.value = []
    words.value = []
    
    await saveAsset(`project:${trackId}:songTitle`, 'New Track')
    await saveAsset(`project:${trackId}:artistName`, 'Unknown Artist')
    await saveAsset(`project:${trackId}:lrc`, '')
    await saveAsset(`project:${trackId}:words`, '[]')
    await deleteAsset(`project:${trackId}:cover`)
    await deleteAsset(`project:${trackId}:audio`)
    
    await updateProjectMetadata()
  }

  async function loadProject(trackId: string) {
    activeProjectId.value = trackId
    await saveAsset('lastActiveProjectId', trackId)
    
    const title = await getAsset(`project:${trackId}:songTitle`)
    songTitle.value = title || 'Untitled Track'
    
    const artist = await getAsset(`project:${trackId}:artistName`)
    artistName.value = artist || 'Unknown Artist'
    
    const coverBlob = await getAsset(`project:${trackId}:cover`)
    if (coverUrl.value.startsWith('blob:')) {
      URL.revokeObjectURL(coverUrl.value)
    }
    if (coverBlob instanceof Blob) {
      coverUrl.value = URL.createObjectURL(coverBlob)
    } else {
      coverUrl.value = ''
    }
    
    const audioBlob = await getAsset(`project:${trackId}:audio`)
    if (playbackStore.audioUrl.startsWith('blob:')) {
      URL.revokeObjectURL(playbackStore.audioUrl)
    }
    if (audioBlob instanceof Blob) {
      playbackStore.setAudioUrl(URL.createObjectURL(audioBlob))
    } else {
      playbackStore.setAudioUrl('')
    }
    
    const storedLrc = await getAsset(`project:${trackId}:lrc`)
    if (storedLrc) {
      rawLrc.value = storedLrc
      lines.value = parseLrc(storedLrc)
      
      const storedWords = await getAsset(`project:${trackId}:words`)
      if (storedWords) {
        words.value = JSON.parse(storedWords)
      } else {
        words.value = []
      }
      
      if (lines.value.length > 0) {
        const lastTime = lines.value[lines.value.length - 1].timestamp
        playbackStore.setDuration(lastTime + 5)
      } else {
        playbackStore.setDuration(30)
      }
    } else {
      rawLrc.value = ''
      lines.value = []
      words.value = []
      playbackStore.setDuration(30)
    }
    
    historyPast.value = []
    historyFuture.value = []
  }

  async function deleteProject(trackId: string) {
    await deleteAsset(`project:${trackId}:songTitle`)
    await deleteAsset(`project:${trackId}:artistName`)
    await deleteAsset(`project:${trackId}:cover`)
    await deleteAsset(`project:${trackId}:audio`)
    await deleteAsset(`project:${trackId}:lrc`)
    await deleteAsset(`project:${trackId}:words`)
    
    const list = await getAsset('projectList') || []
    const filtered = list.filter((p: any) => p.trackId !== trackId)
    projectList.value = filtered
    await saveAsset('projectList', filtered)
    
    if (activeProjectId.value === trackId) {
      if (filtered.length > 0) {
        await loadProject(filtered[0].trackId)
      } else {
        await createNewProject('default-track')
      }
    }
  }

  async function loadPersistedAssets() {
    try {
      await loadProjectList()
      const lastActive = await getAsset('lastActiveProjectId')
      
      if (lastActive) {
        await loadProject(lastActive)
      } else if (projectList.value.length > 0) {
        await loadProject(projectList.value[0].trackId)
      } else {
        await createNewProject('default-track')
      }
    } catch (e) {
      console.error('Failed to load persisted assets from IndexedDB', e)
    }
  }

  async function updateSongTitle(title: string) {
    songTitle.value = title
    await saveAsset(`project:${activeProjectId.value}:songTitle`, title)
    await updateProjectMetadata()
  }

  async function updateArtistName(artist: string) {
    artistName.value = artist
    await saveAsset(`project:${activeProjectId.value}:artistName`, artist)
    await updateProjectMetadata()
  }

  async function updateCoverBlob(blob: Blob) {
    if (coverUrl.value.startsWith('blob:')) {
      URL.revokeObjectURL(coverUrl.value)
    }
    coverUrl.value = URL.createObjectURL(blob)
    await saveAsset(`project:${activeProjectId.value}:cover`, blob)
  }

  async function updateAudioBlob(blob: Blob) {
    if (playbackStore.audioUrl.startsWith('blob:')) {
      URL.revokeObjectURL(playbackStore.audioUrl)
    }
    playbackStore.setAudioUrl(URL.createObjectURL(blob))
    await saveAsset(`project:${activeProjectId.value}:audio`, blob)
  }

  async function deleteAudioAsset() {
    if (playbackStore.audioUrl.startsWith('blob:')) {
      URL.revokeObjectURL(playbackStore.audioUrl)
    }
    playbackStore.setAudioUrl('')
    await deleteAsset(`project:${activeProjectId.value}:audio`)
  }

  return {
    rawLrc,
    lines,
    words,
    songTitle,
    artistName,
    coverUrl,
    activeProjectId,
    projectList,
    activeLineIndex,
    importLrc,
    loadDefaults,
    annotateWords,
    clearAnnotations,
    splitWordToken,
    updateWordTimeOffset,
    updateLineTimestamp,
    handleGroupDeleted,
    undo,
    redo,
    exportState,
    importState,
    loadPersistedAssets,
    updateSongTitle,
    updateArtistName,
    updateCoverBlob,
    updateAudioBlob,
    deleteAudioAsset,
    createNewProject,
    loadProject,
    deleteProject,
    loadProjectList,
    canUndo: computed(() => historyPast.value.length > 0),
    canRedo: computed(() => historyFuture.value.length > 0)
  }
})

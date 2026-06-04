<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { usePlaybackStore } from './stores/playback'
import { useLyricsStore } from './stores/lyrics'
import type { WordToken } from './stores/lyrics'
import { useRhymeGroupsStore } from './stores/rhymeGroups'
import { useEventListener, onClickOutside } from '@vueuse/core'
import draggable from 'vuedraggable'
import WordPopover from './components/WordPopover.vue'
import RemotionMockPlayer from './components/RemotionMockPlayer.vue'

import {
  Undo2,
  Redo2,
  Download,
  Upload,
  Plus,
  Trash2,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  Music,
  Sparkles,
  FileText,
  ChevronDown,
  Save
} from '@lucide/vue'

const playbackStore = usePlaybackStore()
const lyricsStore = useLyricsStore()
const groupsStore = useRhymeGroupsStore()

// Local formatting utility
function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 100)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`
}

// UI state
const isSidebarOpen = ref(true)
const isPopoverOpen = ref(false)
const popoverAnchor = ref<HTMLElement | null>(null)
const selectedTokenIds = ref<string[]>([])
const selectedTokens = computed(() => lyricsStore.words.filter(w => selectedTokenIds.value.includes(w.id)))

// LRC Drag & Drop state
const isDraggingFile = ref(false)

// Select range tracking
const isSelectingRange = ref(false)
const selectStartWord = ref<WordToken | null>(null)

// DAW Syllable Arranger Setup & Mechanics
const isDraggingBlock = ref(false)
const draggedTokenId = ref<string | null>(null)
let dragStartX = 0
let dragStartOffset = 0

const isGridScrubbing = ref(false)

const activeLineWords = computed(() => {
  return lyricsStore.words
    .filter(w => w.lineIndex === lyricsStore.activeLineIndex)
    .sort((a, b) => a.wordIndex - b.wordIndex)
})

const timelineTicks = computed(() => {
  const lineIdx = lyricsStore.activeLineIndex
  const duration = getLineDuration(lineIdx)
  if (duration <= 0) return []
  
  let step = 0.5
  if (duration > 8) step = 2.0
  else if (duration > 4) step = 1.0
  
  const ticks = []
  for (let t = 0; t <= duration; t += step) {
    ticks.push({
      time: t,
      percent: (t / duration) * 100
    })
  }
  return ticks
})

const playheadLeftPercent = computed(() => {
  const lineIdx = lyricsStore.activeLineIndex
  const line = lyricsStore.lines[lineIdx]
  if (!line) return -1
  
  const duration = getLineDuration(lineIdx)
  if (duration <= 0) return -1
  
  const relativeTime = playbackStore.currentTime - line.timestamp
  return (relativeTime / duration) * 100
})

// Project Management UI States & Actions
const isProjectMenuOpen = ref(false)
const projectMenuContainer = ref<HTMLElement | null>(null)

onClickOutside(projectMenuContainer, () => {
  isProjectMenuOpen.value = false
})

async function triggerCreateNewProject() {
  isProjectMenuOpen.value = false
  const trackId = prompt("Enter a unique Track ID for the new project (alphanumeric & underscore only):")
  if (!trackId) return
  
  const cleanTrackId = trackId.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
  if (!cleanTrackId) {
    alert("Invalid Track ID.")
    return
  }

  // Check if trackId already exists
  const exists = lyricsStore.projectList.some(p => p.trackId === cleanTrackId)
  if (exists) {
    alert(`A project with ID "${cleanTrackId}" already exists.`)
    return
  }

  await lyricsStore.createNewProject(cleanTrackId)
}

async function triggerLoadProject(trackId: string) {
  isProjectMenuOpen.value = false
  await lyricsStore.loadProject(trackId)
}

async function triggerDeleteProject(trackId: string) {
  if (confirm(`Are you sure you want to delete project "${trackId}"? This cannot be undone.`)) {
    isProjectMenuOpen.value = false
    await lyricsStore.deleteProject(trackId)
  }
}

function triggerSaveActiveProject() {
  isProjectMenuOpen.value = false
  alert(`Project "${lyricsStore.activeProjectId}" is automatically saved on every change!`)
}

// Load persisted IndexedDB assets on startup, fallback to defaults if empty
onMounted(async () => {
  await lyricsStore.loadPersistedAssets()
  if (lyricsStore.lines.length === 0) {
    lyricsStore.loadDefaults()
  }
})

const flatWords = computed(() => lyricsStore.words)

// Keydown listeners for keyboard shortcuts
useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  const target = e.target as HTMLElement
  if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') {
    return
  }

  // Space for play/pause
  if (e.code === 'Space') {
    e.preventDefault()
    playbackStore.togglePlay()
  }

  // Ctrl + Z for Undo / Ctrl + Shift + Z for Redo
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) {
      lyricsStore.redo()
    } else {
      lyricsStore.undo()
    }
  }
})

// Scroll active lyric line smoothly into view
watch(
  () => lyricsStore.activeLineIndex,
  (newIdx) => {
    const el = document.getElementById(`lyric-line-${newIdx}`)
    if (el) {
      el.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest'
      })
    }
  }
)

// LRC File parsing trigger
function handleLrcUpload(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (event) => {
    const text = event.target?.result as string
    lyricsStore.importLrc(text)
  }
  reader.readAsText(file)
}

// Song Cover artwork uploader
function handleCoverUpload(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (event) => {
    lyricsStore.coverUrl = event.target?.result as string
  }
  reader.readAsDataURL(file)
}

// Drag & Drop LRC loaders
function onDragOver(e: DragEvent) {
  e.preventDefault()
  isDraggingFile.value = true
}

function onDragLeave() {
  isDraggingFile.value = false
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  isDraggingFile.value = false
  const file = e.dataTransfer?.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (event) => {
    const text = event.target?.result as string
    lyricsStore.importLrc(text)
  }
  reader.readAsText(file)
}

// Annotation State Exporters
function handleExport() {
  const dataStr = lyricsStore.exportState()
  const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr)
  
  const exportFileDefaultName = 'rhymeforge_annotations.json'
  
  const linkElement = document.createElement('a')
  linkElement.setAttribute('href', dataUri)
  linkElement.setAttribute('download', exportFileDefaultName)
  linkElement.click()
}

function handleImportAnnotations(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (event) => {
    const text = event.target?.result as string
    lyricsStore.importState(text)
  }
  reader.readAsText(file)
}

// Selection & Drag mechanics for word tokens
function startWordSelection(word: WordToken, e: MouseEvent) {
  if (e.button !== 0) return
  
  isSelectingRange.value = true
  selectStartWord.value = word
  selectedTokenIds.value = [word.id]
  popoverAnchor.value = e.currentTarget as HTMLElement
  isPopoverOpen.value = false
}

function hoverWordSelection(word: WordToken) {
  if (!isSelectingRange.value || !selectStartWord.value) return

  const startIdx = flatWords.value.findIndex(w => w.id === selectStartWord.value!.id)
  const currentIdx = flatWords.value.findIndex(w => w.id === word.id)

  if (startIdx === -1 || currentIdx === -1) return

  const min = Math.min(startIdx, currentIdx)
  const max = Math.max(startIdx, currentIdx)

  selectedTokenIds.value = flatWords.value.slice(min, max + 1).map(w => w.id)
}

function endWordSelection() {
  if (!isSelectingRange.value) return
  isSelectingRange.value = false
  
  if (selectedTokenIds.value.length > 0) {
    isPopoverOpen.value = true
  }
}

function isWordSelected(word: WordToken): boolean {
  return selectedTokenIds.value.includes(word.id)
}

useEventListener(window, 'mouseup', () => {
  endWordSelection()
})

// Highlight styles mapping
function getWordInlineStyle(word: WordToken) {
  const line = lyricsStore.lines[word.lineIndex]
  const isActiveLine = lyricsStore.activeLineIndex === word.lineIndex
  const isReached = playbackStore.currentTime >= (line?.timestamp || 0) + word.timeOffset

  const group = groupsStore.groups.find(g => g.id === word.groupId)
  
  const styles: Record<string, string> = {
    transition: 'all 0.15s ease'
  }

  // Dim active line words that haven't been reached yet (karaoke sweep effect)
  if (isActiveLine && !isReached) {
    styles.opacity = '0.35'
  }

  if (!group) return styles

  styles['--group-color'] = group.color

  // Color matching inline preview
  if (!isActiveLine || isReached) {
    if (word.highlightStyle === 'fill') {
      styles.backgroundColor = hexToRgba(group.color, word.intensity * 0.25)
      styles.color = group.color
      styles.borderColor = hexToRgba(group.color, word.intensity * 0.5)
      styles.borderWidth = '1px'
    } else if (word.highlightStyle === 'underline') {
      styles.borderBottom = `2px solid ${hexToRgba(group.color, word.intensity)}`
    } else if (word.highlightStyle === 'glow') {
      styles.textShadow = `0 0 4px ${group.color}`
      styles.color = '#ffffff'
    } else if (word.highlightStyle === 'box') {
      styles.border = `1px dashed ${hexToRgba(group.color, word.intensity)}`
    }
  }

  if (groupsStore.activeHighlightGroupId === word.groupId) {
    styles.boxShadow = `0 0 10px ${group.color}`
    styles.scale = '1.05'
  }

  return styles
}

function hexToRgba(hex: string, alpha: number): string {
  hex = hex.replace('#', '')
  if (hex.length === 3) {
    hex = hex.split('').map(c => c + c).join('')
  }
  const r = parseInt(hex.substring(0, 2), 16)
  const g = parseInt(hex.substring(2, 4), 16)
  const b = parseInt(hex.substring(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function getGroupWordCount(groupId: string): number {
  return lyricsStore.words.filter(w => w.groupId === groupId).length
}

// Inline timeline metric getters
function getLineDuration(lineIdx: number): number {
  const line = lyricsStore.lines[lineIdx]
  if (!line) return 0
  const nextLine = lyricsStore.lines[lineIdx + 1]
  if (nextLine) {
    return Math.max(0.1, nextLine.timestamp - line.timestamp)
  }
  return Math.max(0.1, playbackStore.duration - line.timestamp)
}

function getDAWBlockStyle(word: WordToken) {
  const lineIdx = lyricsStore.activeLineIndex
  const lineDuration = getLineDuration(lineIdx)
  if (lineDuration <= 0) return {}

  const left = (word.timeOffset / lineDuration) * 100
  
  // Calculate duration of the block
  let blockDuration = 0.3 // default
  const wordsInLine = activeLineWords.value
  const currentSortedIdx = wordsInLine.findIndex(w => w.id === word.id)
  
  if (currentSortedIdx !== -1) {
    if (currentSortedIdx < wordsInLine.length - 1) {
      blockDuration = Math.max(0.1, wordsInLine[currentSortedIdx + 1].timeOffset - word.timeOffset)
    } else {
      blockDuration = Math.max(0.1, lineDuration - word.timeOffset)
    }
  }
  
  const width = (blockDuration / lineDuration) * 100
  const group = groupsStore.groups.find(g => g.id === word.groupId)
  
  const styles: Record<string, string> = {
    left: `${left}%`,
    width: `${width}%`,
  }
  
  if (group) {
    styles.backgroundColor = hexToRgba(group.color, 0.15)
    styles.borderColor = group.color
    styles.boxShadow = `0 0 6px ${hexToRgba(group.color, 0.2)}`
  } else {
    styles.backgroundColor = '#161622'
    styles.borderColor = '#2d2d48'
  }
  
  return styles
}

function startBlockDrag(tokenId: string, event: MouseEvent) {
  event.stopPropagation()
  event.preventDefault()
  
  isDraggingBlock.value = true
  draggedTokenId.value = tokenId
  dragStartX = event.clientX
  
  const token = lyricsStore.words.find(w => w.id === tokenId)
  if (token) {
    dragStartOffset = token.timeOffset
  }
  
  window.addEventListener('mousemove', handleBlockDrag)
  window.addEventListener('mouseup', stopBlockDrag)
}

function handleBlockDrag(event: MouseEvent) {
  if (!isDraggingBlock.value || !draggedTokenId.value) return
  
  const activeLineIdx = lyricsStore.activeLineIndex
  const lineDuration = getLineDuration(activeLineIdx)
  if (lineDuration <= 0) return
  
  const gridEl = document.getElementById('daw-grid-timeline')
  if (!gridEl) return
  
  const rect = gridEl.getBoundingClientRect()
  const deltaX = event.clientX - dragStartX
  const deltaTime = (deltaX / rect.width) * lineDuration
  
  let newOffset = dragStartOffset + deltaTime
  newOffset = Math.max(0, Math.min(lineDuration - 0.05, newOffset))
  
  // Snap to frame (30fps)
  const frameDuration = 1 / 30
  newOffset = Math.round(newOffset / frameDuration) * frameDuration
  
  lyricsStore.updateWordTimeOffset(draggedTokenId.value, newOffset)
}

function stopBlockDrag() {
  isDraggingBlock.value = false
  draggedTokenId.value = null
  window.removeEventListener('mousemove', handleBlockDrag)
  window.removeEventListener('mouseup', stopBlockDrag)
}

function startGridScrub(event: MouseEvent) {
  if (event.button !== 0) return
  
  // Don't scrub if clicking on a draggable block
  const target = event.target as HTMLElement
  if (target.closest('.daw-block')) return
  
  isGridScrubbing.value = true
  handleGridScrub(event)
  
  window.addEventListener('mousemove', handleGridScrub)
  window.addEventListener('mouseup', stopGridScrub)
}

function handleGridScrub(event: MouseEvent) {
  if (isDraggingBlock.value) return
  
  const activeLineIdx = lyricsStore.activeLineIndex
  const line = lyricsStore.lines[activeLineIdx]
  if (!line) return
  
  const lineDuration = getLineDuration(activeLineIdx)
  const gridEl = document.getElementById('daw-grid-timeline')
  if (!gridEl) return
  
  const rect = gridEl.getBoundingClientRect()
  const clickX = event.clientX - rect.left
  const ratio = Math.max(0, Math.min(1, clickX / rect.width))
  
  const targetTime = line.timestamp + ratio * lineDuration
  playbackStore.seek(targetTime)
}

function stopGridScrub() {
  isGridScrubbing.value = false
  window.removeEventListener('mousemove', handleGridScrub)
  window.removeEventListener('mouseup', stopGridScrub)
}

function selectAndOpenPopover(word: WordToken, event: MouseEvent) {
  event.stopPropagation()
  event.preventDefault()
  
  selectedTokenIds.value = [word.id]
  popoverAnchor.value = event.currentTarget as HTMLElement
  isPopoverOpen.value = true
}

function adjustActiveLineTime(amount: number) {
  const lineIdx = lyricsStore.activeLineIndex
  const line = lyricsStore.lines[lineIdx]
  if (line) {
    lyricsStore.updateLineTimestamp(lineIdx, line.timestamp + amount)
  }
}

// Add group sidebar action
function promptNewGroup() {
  const colors = ['#00f0ff', '#39ff14', '#ff4757', '#bd42ff', '#ffb300']
  const randomColor = colors[Math.floor(Math.random() * colors.length)]
  const name = `Group ${groupsStore.groups.length + 1}`
  groupsStore.addGroup(name, randomColor)
}

function handleTimestampChange(lineIdx: number, value: string) {
  const parsedSeconds = parseTimeToSeconds(value)
  if (parsedSeconds !== null) {
    lyricsStore.updateLineTimestamp(lineIdx, parsedSeconds)
  } else {
    alert("Invalid time format. Please use 'mm:ss.xx' or raw seconds (e.g. '00:04' or '4.5').")
  }
}

function parseTimeToSeconds(timeStr: string): number | null {
  const parts = timeStr.trim().split(':')
  if (parts.length === 2) {
    const minutes = parseInt(parts[0], 10)
    const seconds = parseFloat(parts[1])
    if (!isNaN(minutes) && !isNaN(seconds)) {
      return minutes * 60 + seconds
    }
  } else {
    const seconds = parseFloat(timeStr)
    if (!isNaN(seconds)) {
      return seconds
    }
  }
  return null
}

// Delete group helper with validation
function confirmDeleteGroup(id: string) {
  const group = groupsStore.groups.find(g => g.id === id)
  if (!group) return
  
  if (confirm(`Are you sure you want to delete the group "${group.name}"? Words in this group will be cleared.`)) {
    lyricsStore.handleGroupDeleted(id)
    groupsStore.deleteGroup(id)
  }
}
</script>

<template>
  <div class="flex h-screen w-screen flex-col bg-[#0a0a0f] text-slate-200">
    
    <!-- TOP NAVBAR HEADER -->
    <header class="flex h-12 items-center justify-between border-b border-darkBorder bg-darkHeader px-4 z-30 select-none">
      <div class="flex items-center gap-2">
        <div class="flex h-7 w-7 items-center justify-center rounded bg-gradient-to-br from-cyan-400 to-indigo-500 shadow-md">
          <Sparkles class="h-4.5 w-4.5 text-black font-black" />
        </div>
        <span class="font-sans text-lg font-black uppercase tracking-wider text-white">Rhyme<span class="text-cyan-400">Forge</span></span>
        <span class="text-[10px] text-slate-500 border border-darkBorder bg-darkBg px-1.5 py-0.5 rounded font-mono mr-2">v1.0 BETA</span>
        
        <div class="h-4 w-px bg-darkBorder mx-1"></div>

        <!-- Project Selector Dropdown -->
        <div ref="projectMenuContainer" class="relative inline-block text-left">
          <button
            @click="isProjectMenuOpen = !isProjectMenuOpen"
            class="flex h-8 items-center gap-1.5 rounded border border-[#2d2d46] bg-darkBg hover:bg-[#161626] text-xs font-bold text-white px-3 transition cursor-pointer"
            title="Manage Projects"
          >
            <span>Project: <span class="text-cyan-400 font-mono">{{ lyricsStore.activeProjectId }}</span></span>
            <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
          </button>
          
          <div
            v-if="isProjectMenuOpen"
            class="absolute left-0 mt-1 w-56 rounded border border-darkBorder bg-darkHeader shadow-2xl z-50 py-1"
          >
            <button
              @click="triggerCreateNewProject"
              class="w-full flex items-center gap-2 px-3 py-2 text-xs text-left text-white hover:bg-cyan-950/20 hover:text-cyan-400 transition cursor-pointer"
            >
              <Plus class="h-3.5 w-3.5" />
              <span>Create New Project</span>
            </button>
            <button
              @click="triggerSaveActiveProject"
              class="w-full flex items-center gap-2 px-3 py-2 text-xs text-left text-white hover:bg-cyan-950/20 hover:text-cyan-400 transition cursor-pointer"
            >
              <Save class="h-3.5 w-3.5" />
              <span>Save Project</span>
            </button>

            <div class="border-t border-darkBorder/40 my-1"></div>

            <div class="px-3 py-1 text-[10px] uppercase font-bold text-slate-500">
              Load Project
            </div>
            
            <div class="max-h-48 overflow-y-auto">
              <div
                v-for="project in lyricsStore.projectList"
                :key="project.trackId"
                class="group flex items-center justify-between px-3 py-1.5 hover:bg-[#161626] transition"
              >
                <button
                  @click="triggerLoadProject(project.trackId)"
                  class="flex-1 text-left text-xs text-slate-300 group-hover:text-white truncate font-mono cursor-pointer"
                  :class="{ 'text-cyan-400 font-bold': project.trackId === lyricsStore.activeProjectId }"
                >
                  {{ project.trackId }}
                  <span class="block text-[9px] text-slate-500 font-sans truncate">
                    {{ project.songTitle || 'Untitled' }} • {{ project.artistName || 'Unknown' }}
                  </span>
                </button>
                
                <button
                  v-if="project.trackId !== 'default-track'"
                  @click.stop="triggerDeleteProject(project.trackId)"
                  class="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 p-1 transition cursor-pointer"
                  title="Delete Project"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Center Action Items -->
      <div class="flex items-center gap-2">
        <!-- Undo/Redo -->
        <button
          @click="lyricsStore.undo"
          :disabled="!lyricsStore.canUndo"
          class="flex h-8 items-center justify-center gap-1.5 rounded border border-darkBorder px-2.5 text-xs font-semibold bg-darkBg hover:bg-[#161626] text-slate-300 disabled:opacity-40 disabled:hover:bg-darkBg transition"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 class="h-3.5 w-3.5" />
          <span>Undo</span>
        </button>
        <button
          @click="lyricsStore.redo"
          :disabled="!lyricsStore.canRedo"
          class="flex h-8 items-center justify-center gap-1.5 rounded border border-darkBorder px-2.5 text-xs font-semibold bg-darkBg hover:bg-[#161626] text-slate-300 disabled:opacity-40 disabled:hover:bg-darkBg transition"
          title="Redo (Ctrl+Shift+Z)"
        >
          <Redo2 class="h-3.5 w-3.5" />
          <span>Redo</span>
        </button>

        <div class="h-4 w-px bg-darkBorder mx-1"></div>

        <!-- Annotation Config JSON Import/Export -->
        <button
          @click="handleExport"
          class="flex h-8 items-center justify-center gap-1.5 rounded border border-darkBorder bg-[#141d24] text-cyan-400 hover:bg-[#1a2b38] hover:border-cyan-500/40 px-3 text-xs font-bold transition"
          title="Export annotations to JSON"
        >
          <Download class="h-3.5 w-3.5" />
          <span>Export State</span>
        </button>
        <label
          class="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded border border-darkBorder bg-darkBg hover:bg-[#161626] text-slate-300 px-3 text-xs font-semibold transition"
          title="Import annotations from JSON"
        >
          <Upload class="h-3.5 w-3.5" />
          <span>Import State</span>
          <input
            type="file"
            accept=".json"
            @change="handleImportAnnotations"
            class="hidden"
          />
        </label>
      </div>

      <!-- Right Toggle panel item -->
      <button
        @click="isSidebarOpen = !isSidebarOpen"
        class="flex h-8 w-8 items-center justify-center rounded border border-darkBorder bg-darkBg text-slate-400 hover:text-slate-200 hover:bg-[#181824] transition"
        title="Toggle Rhyme Groups Sidebar"
      >
        <ChevronRight v-if="isSidebarOpen" class="h-4 w-4" />
        <ChevronLeft v-else class="h-4 w-4" />
      </button>
    </header>

    <!-- MAIN TWO-COLUMN SPLIT GRID CONTAINER -->
    <div class="flex flex-1 overflow-hidden">
      
      <!-- LEFT COLUMN: LYRICS TIMELINE EDITOR (50% width, full height) -->
      <section 
        class="w-[50%] flex flex-col border-r border-darkBorder bg-[#08080c] relative overflow-hidden"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
      >
        <!-- Overlay file upload trigger on hover drag -->
        <div 
          v-if="isDraggingFile"
          class="absolute inset-0 bg-cyan-950/80 border-2 border-dashed border-cyan-400 flex flex-col items-center justify-center z-40 p-6 text-center transition duration-150"
        >
          <Upload class="h-12 w-12 text-cyan-400 animate-bounce mb-3" />
          <p class="font-bold text-white text-lg">Drop your lyrics LRC file here!</p>
          <p class="text-xs text-slate-400 mt-1">Accepts standard sync timestamps in .lrc formatting.</p>
        </div>

        <!-- Lyrics Editor Header Actions -->
        <div class="flex items-center justify-between border-b border-darkBorder bg-darkHeader px-4 py-2 select-none z-10">
          <div class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <FileText class="h-3.5 w-3.5 text-cyan-400" />
            <span>Lyrics Tokenizer & Timelines</span>
          </div>
          <!-- Import LRC File Picker -->
          <label class="flex cursor-pointer items-center gap-1 text-[11px] font-bold text-cyan-400 hover:text-cyan-300 transition">
            <Upload class="h-3 w-3" /> Import LRC
            <input
              type="file"
              accept=".lrc"
              @change="handleLrcUpload"
              class="hidden"
            />
          </label>
        </div>

        <!-- Lyrics Editor Scrolling Wrapper -->
        <div class="flex-1 overflow-y-auto px-6 py-6 space-y-4">
          
          <!-- Track & Asset Configuration Panel -->
          <div class="border border-darkBorder rounded-lg bg-[#0c0c12] p-4 mb-4 space-y-4 select-none">
            <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-darkBorder/40 pb-2 flex items-center gap-1.5">
              <Sparkles class="h-3.5 w-3.5 text-cyan-400" />
              <span>Track & Asset Configuration</span>
            </h3>
            
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <!-- Left side: Cover & Metadata -->
              <div class="flex items-center gap-4">
                <!-- Cover art click uploader -->
                <label class="relative flex h-20 w-20 flex-shrink-0 cursor-pointer items-center justify-center rounded-xl border border-darkBorder bg-darkBg hover:bg-[#161626] hover:border-cyan-500/40 overflow-hidden group transition">
                  <img v-if="lyricsStore.coverUrl" :src="lyricsStore.coverUrl" class="h-full w-full object-cover" />
                  <div v-else class="flex flex-col items-center justify-center text-slate-500 hover:text-slate-300">
                    <Music class="h-6 w-6" />
                    <span class="text-[10px] mt-1 font-semibold">Cover</span>
                  </div>
                  <input type="file" accept="image/*" class="hidden" @change="e => {
                    const file = (e.target as HTMLInputElement).files?.[0];
                    if (file) lyricsStore.updateCoverBlob(file);
                  }" />
                  <div v-if="lyricsStore.coverUrl" class="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] text-white font-bold transition">
                    Change
                  </div>
                </label>
                
                <!-- Title & Artist inputs -->
                <div class="flex-1 space-y-2 min-w-0">
                  <div>
                    <label class="text-[10px] uppercase font-bold text-slate-500 block mb-0.5">Song Title</label>
                    <input
                      :value="lyricsStore.songTitle"
                      @input="e => lyricsStore.updateSongTitle((e.target as HTMLInputElement).value)"
                      type="text"
                      placeholder="Title"
                      class="w-full bg-darkBg border border-darkBorder text-xs text-white rounded px-2.5 py-1.5 focus:outline-none focus:border-cyan-400 transition"
                      title="Song Title"
                    />
                  </div>
                  <div>
                    <label class="text-[10px] uppercase font-bold text-slate-500 block mb-0.5">Artist Name</label>
                    <input
                      :value="lyricsStore.artistName"
                      @input="e => lyricsStore.updateArtistName((e.target as HTMLInputElement).value)"
                      type="text"
                      placeholder="Artist"
                      class="w-full bg-darkBg border border-darkBorder text-xs text-white rounded px-2.5 py-1.5 focus:outline-none focus:border-cyan-400 transition"
                      title="Artist Name"
                    />
                  </div>
                </div>
              </div>

              <!-- Right side: Audio Uploader -->
              <div class="flex flex-col justify-center border border-dashed border-darkBorder rounded-xl bg-darkBg/30 p-3 h-20">
                <label class="flex flex-col items-center justify-center cursor-pointer h-full hover:text-cyan-400 text-slate-400 transition">
                  <div v-if="playbackStore.audioUrl" class="flex items-center gap-2 w-full">
                    <!-- Audio File Loaded status -->
                    <div class="h-8 w-8 rounded-full bg-emerald-950 flex items-center justify-center border border-emerald-950/40">
                      <Music class="h-4 w-4 text-emerald-400" />
                    </div>
                    <div class="flex-1 min-w-0 text-left">
                      <p class="text-xs font-bold text-emerald-400">Audio Track Loaded</p>
                      <p class="text-[10px] text-slate-500 truncate">Saved in IndexedDB</p>
                    </div>
                    <!-- Delete button -->
                    <button @click.prevent="lyricsStore.deleteAudioAsset" class="text-slate-500 hover:text-red-400 p-1 rounded transition ml-2">
                      <Trash2 class="h-4 w-4" />
                    </button>
                  </div>
                  <div v-else class="flex flex-col items-center justify-center">
                    <Upload class="h-5 w-5 mb-1" />
                    <p class="text-xs font-bold">Select Audio File (.mp3, .wav)</p>
                    <p class="text-[10px] text-slate-500 mt-0.5">Will be saved to IndexedDB</p>
                  </div>
                  <input type="file" accept="audio/*" class="hidden" @change="e => {
                    const file = (e.target as HTMLInputElement).files?.[0];
                    if (file) lyricsStore.updateAudioBlob(file);
                  }" />
                </label>
              </div>
            </div>
          </div>

          <!-- Empty State -->
          <div 
            v-if="lyricsStore.lines.length === 0" 
            class="h-full flex flex-col items-center justify-center text-center p-8 border border-dashed border-darkBorder rounded-lg bg-[#0e0e16]"
          >
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-950 border border-cyan-950/50 mb-4 animate-pulse">
              <Music class="h-6 w-6 text-cyan-400" />
            </div>
            <h3 class="font-bold text-slate-200">No synchronized lyrics loaded</h3>
            <p class="text-xs text-slate-400 max-w-[280px] mt-1.5 leading-relaxed">
              Drag-and-drop a <span class="font-mono text-cyan-400">.lrc</span> file here, or click standard Import LRC to load.
            </p>
          </div>

          <!-- Lyrics List -->
          <div v-else class="space-y-4 select-none">
            <div
              v-for="(line, lineIdx) in lyricsStore.lines"
              :key="lineIdx"
              :id="`lyric-line-${lineIdx}`"
              :class="[
                'flex flex-col gap-2 rounded border-l-2 p-3 transition duration-150 bg-[#0e0e17]/35 border-[#1c1c30]/40 cursor-pointer',
                lyricsStore.activeLineIndex === lineIdx
                  ? 'border-cyan-400 bg-cyan-950/10 bg-opacity-30 text-white shadow-[0_0_15px_rgba(34,211,238,0.05)]'
                  : 'hover:bg-[#12121e]/80 text-slate-400 border-transparent'
              ]"
              @click="playbackStore.seek(line.timestamp)"
            >
              <!-- Info metadata block -->
              <div class="flex items-center gap-4">
                <!-- Editable Line timestamp badge input -->
                <input
                  type="text"
                  :value="formatTime(line.timestamp).slice(0, 5)"
                  @change="e => handleTimestampChange(lineIdx, (e.target as HTMLInputElement).value)"
                  @click.stop
                  class="mt-0.5 w-12 text-center select-all rounded bg-[#181824] px-1 py-0.5 text-[10px] font-mono font-bold text-slate-400 focus:text-cyan-400 focus:bg-[#202030] focus:border-cyan-400 border border-[#2d2d46] focus:outline-none transition cursor-text"
                  title="Edit line timestamp start (mm:ss or seconds)"
                />

                <!-- Lyric Line Words Segment -->
                <div class="flex-1 font-lyrics text-base font-bold leading-relaxed tracking-wide select-none">
                  <template
                    v-for="(wordToken, idx) in flatWords.filter(w => w.lineIndex === lineIdx)"
                    :key="wordToken.id"
                  >
                    <span
                      class="word-token rounded px-0.5 inline-flex items-baseline select-none transition"
                      :class="{ 'selected-in-range': isWordSelected(wordToken) }"
                      :style="getWordInlineStyle(wordToken)"
                      @mousedown="startWordSelection(wordToken, $event)"
                      @mouseenter="hoverWordSelection(wordToken)"
                    >
                      {{ wordToken.word }}
                      <sup v-if="wordToken.timeOffset > 0" class="text-[8px] font-mono text-indigo-400 opacity-80 pl-0.5 pointer-events-none">
                        +{{ Math.round(wordToken.timeOffset * 30) }}f
                      </sup>
                    </span>
                    <!-- Staggered syllable space rendering -->
                    <span v-if="idx < flatWords.filter(w => w.lineIndex === lineIdx).length - 1 && !wordToken.noSpaceAfter" class="select-none pointer-events-none"> </span>
                  </template>
                </div>
              </div>

            </div>
          </div>
        </div>

        <!-- DAW Syllable Arranger Panel -->
        <div class="h-[340px] border-t border-[#1c1c30] bg-[#09090e] flex flex-col shrink-0 relative z-20 select-none">
          <!-- Arranger Header -->
          <div class="flex items-center justify-between px-4 py-2 border-b border-darkBorder bg-[#0f0f18]">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-xs font-black uppercase tracking-wider text-slate-400">DAW Syllable Arranger</span>
              <span class="text-[10px] text-slate-500 font-medium truncate max-w-[200px] md:max-w-[300px]" v-if="lyricsStore.lines[lyricsStore.activeLineIndex]">
                Line {{ lyricsStore.activeLineIndex + 1 }}: "{{ lyricsStore.lines[lyricsStore.activeLineIndex].text }}"
              </span>
            </div>
            
            <!-- Controls (Fine control buttons) -->
            <div class="flex items-center gap-2 flex-shrink-0" v-if="lyricsStore.lines[lyricsStore.activeLineIndex]">
              <button 
                @click="adjustActiveLineTime(-0.1)"
                class="h-6 px-1.5 rounded border border-[#2d2d46] bg-darkBg text-[10px] font-bold text-slate-400 hover:text-white transition cursor-pointer"
                title="Shift active line start -0.1s"
              >
                -0.1s
              </button>
              <button 
                @click="adjustActiveLineTime(0.1)"
                class="h-6 px-1.5 rounded border border-[#2d2d46] bg-darkBg text-[10px] font-bold text-slate-400 hover:text-white transition cursor-pointer"
                title="Shift active line start +0.1s"
              >
                +0.1s
              </button>
              <span class="text-[10px] text-slate-500 font-mono">
                Start: {{ formatTime(lyricsStore.lines[lyricsStore.activeLineIndex].timestamp) }}
              </span>
            </div>
          </div>

          <!-- Arranger Grid Workspace -->
          <div class="flex-1 flex overflow-hidden relative">
            
            <!-- Left track labels (Word list) -->
            <div class="w-24 border-r border-darkBorder bg-[#07070b] flex flex-col overflow-y-auto select-none">
              <!-- Header cell for time ruler -->
              <div class="h-6 border-b border-darkBorder flex-shrink-0 bg-darkHeader flex items-center justify-center">
                <span class="text-[9px] font-bold uppercase tracking-wider text-slate-600">Syllable</span>
              </div>
              
              <!-- Word labels rows -->
              <div 
                v-for="wordToken in activeLineWords" 
                :key="wordToken.id" 
                class="h-10 border-b border-darkBorder/40 px-2 flex items-center gap-1.5 hover:bg-[#12121c]/40 transition text-xs font-bold font-mono text-slate-300 min-w-0"
              >
                <span 
                  class="h-2 w-2 rounded-full flex-shrink-0"
                  :style="{ 
                    backgroundColor: groupsStore.groups.find(g => g.id === wordToken.groupId)?.color || '#4b5563',
                    boxShadow: wordToken.groupId ? `0 0 4px ${groupsStore.groups.find(g => g.id === wordToken.groupId)?.color}` : 'none'
                  }"
                ></span>
                <span class="truncate hover:text-cyan-400 cursor-pointer" @click="selectAndOpenPopover(wordToken, $event)">
                  {{ wordToken.word }}
                </span>
              </div>
              
              <!-- Fallback empty track labels -->
              <div v-if="activeLineWords.length === 0" class="flex-1 flex items-center justify-center text-center p-2">
                <span class="text-[10px] text-slate-600">Empty</span>
              </div>
            </div>

            <!-- Right grid timeline (Piano roll workspace) -->
            <div 
              id="daw-grid-timeline"
              class="flex-1 flex flex-col overflow-hidden relative bg-[#09090e] cursor-crosshair select-none"
              @mousedown="startGridScrub"
            >
              <!-- Time Ruler ticks at the top -->
              <div class="h-6 border-b border-darkBorder bg-darkHeader relative flex-shrink-0">
                <div 
                  v-for="tick in timelineTicks" 
                  :key="tick.time"
                  class="absolute top-0 bottom-0 border-l border-darkBorder/40 text-[8px] font-mono text-slate-500 pl-1 pt-1 leading-none"
                  :style="{ left: `${tick.percent}%` }"
                >
                  {{ tick.time.toFixed(1) }}s
                </div>
              </div>

              <!-- Rows Workspace -->
              <div class="flex-1 overflow-y-auto relative">
                
                <!-- Vertical Grid lines (draws through background) -->
                <div class="absolute inset-0 pointer-events-none z-0">
                  <div 
                    v-for="tick in timelineTicks" 
                    :key="'grid-' + tick.time"
                    class="absolute top-0 bottom-0 border-l border-darkBorder/15"
                    :style="{ left: `${tick.percent}%` }"
                  ></div>
                </div>

                <!-- Draggable blocks inside their row tracks -->
                <div 
                  v-for="wordToken in activeLineWords" 
                  :key="wordToken.id"
                  class="h-10 border-b border-[#1c1c30]/20 relative flex items-center z-10"
                >
                  <!-- Draggable Block pill -->
                  <div 
                    class="daw-block absolute h-7 rounded border font-mono text-[10px] font-bold flex items-center justify-between px-2 cursor-grab active:cursor-grabbing transition duration-75"
                    :class="[
                      isWordSelected(wordToken)
                        ? 'border-white bg-[#1c1c38] text-white shadow-lg selected-in-range'
                        : 'border-[#2d2d48]/80 text-slate-300'
                    ]"
                    :style="getDAWBlockStyle(wordToken)"
                    @mousedown.stop="startBlockDrag(wordToken.id, $event)"
                    @click.stop="selectAndOpenPopover(wordToken, $event)"
                  >
                    <!-- Left border matching group color -->
                    <div 
                      class="absolute left-0 top-0 bottom-0 w-1 rounded-l" 
                      :style="{ backgroundColor: groupsStore.groups.find(g => g.id === wordToken.groupId)?.color || '#4b5563' }"
                    ></div>

                    <span class="truncate pl-1 select-none pointer-events-none">{{ wordToken.word }}</span>
                    <span class="text-[8px] opacity-60 font-mono select-none pointer-events-none pl-1 text-slate-400">
                      +{{ (wordToken.timeOffset).toFixed(2) }}s
                    </span>
                  </div>
                </div>
                
                <!-- Fallback message -->
                <div v-if="activeLineWords.length === 0" class="absolute inset-0 flex items-center justify-center text-slate-600 text-xs">
                  Select or play a lyric line above to arrange syllables.
                </div>
              </div>

              <!-- DAW playhead sweep pointer line -->
              <div 
                class="absolute top-6 bottom-0 w-0.5 bg-red-500 z-20 pointer-events-none"
                :style="{ 
                  left: `${playheadLeftPercent}%`,
                  opacity: playheadLeftPercent >= 0 && playheadLeftPercent <= 100 ? 1 : 0
                }"
              >
                <!-- Triangle tip indicator -->
                <div class="absolute top-0 -left-1.5 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-red-500"></div>
              </div>

            </div>

          </div>
        </div>

        <!-- Annotation Float Popover component -->
        <WordPopover
          :is-open="isPopoverOpen"
          :selected-tokens="selectedTokens"
          :anchor-element="popoverAnchor"
          @close="isPopoverOpen = false"
        />
      </section>

      <!-- RIGHT COLUMN: FULL-HEIGHT REMOTION PREVIEW CANVAS MONITOR (flex-1) -->
      <section class="flex-1 flex flex-col bg-[#0e0e16] overflow-hidden p-6 z-10">
        <!-- Render full vertical player taking 100% height -->
        <div class="flex-1 overflow-hidden flex flex-col">
          <RemotionMockPlayer />
        </div>
      </section>

      <transition name="sidebar-slide">
        <aside
          v-if="isSidebarOpen"
          class="w-[220px] flex flex-col bg-darkHeader border-l border-darkBorder text-slate-300 select-none z-20"
        >
          <!-- Track Info / Metadata Header & Editor -->
          <div class="flex flex-col border-b border-darkBorder bg-darkHeader p-3 space-y-3">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Track Info</span>
            
            <div class="flex items-center gap-3">
              <!-- Click-to-upload Cover Square -->
              <label class="relative flex h-16 w-16 cursor-pointer items-center justify-center rounded-lg border border-darkBorder bg-darkBg hover:bg-[#161626] hover:border-cyan-500/40 overflow-hidden group transition">
                <img v-if="lyricsStore.coverUrl" :src="lyricsStore.coverUrl" class="h-full w-full object-cover" />
                <div v-else class="flex flex-col items-center justify-center text-slate-500 hover:text-slate-300">
                  <Music class="h-5 w-5" />
                  <span class="text-[9px] mt-0.5">Upload</span>
                </div>
                <input type="file" accept="image/*" class="hidden" @change="handleCoverUpload" />
                
                <!-- Tiny absolute overlay on hover -->
                <div v-if="lyricsStore.coverUrl" class="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] text-white font-bold transition">
                  Change
                </div>
              </label>

              <!-- Track Name & Artist Inputs -->
              <div class="flex-1 space-y-1.5 min-w-0">
                <input
                  v-model="lyricsStore.songTitle"
                  type="text"
                  placeholder="Song Title"
                  class="w-full bg-darkBg border border-darkBorder text-[11px] text-white rounded px-2 py-1 focus:outline-none focus:border-cyan-400"
                  title="Song Title"
                />
                <input
                  v-model="lyricsStore.artistName"
                  type="text"
                  placeholder="Artist"
                  class="w-full bg-darkBg border border-darkBorder text-[11px] text-white rounded px-2 py-1 focus:outline-none focus:border-cyan-400"
                  title="Artist Name"
                />
              </div>
            </div>
          </div>

          <!-- Header title sidebar -->
          <div class="flex h-10 items-center justify-between border-b border-darkBorder bg-darkHeader px-4 py-2">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Rhyme Groups</span>
            <button
              @click="promptNewGroup"
              class="flex h-6 w-6 items-center justify-center rounded border border-darkBorder hover:border-cyan-500 bg-darkBg text-cyan-400 hover:bg-cyan-950/20 hover:scale-105 transition"
              title="Add New Group"
            >
              <Plus class="h-3.5 w-3.5" />
            </button>
          </div>

          <!-- Draggable scroll list -->
          <div class="flex-1 overflow-y-auto p-3 space-y-2">
            <draggable
              v-model="groupsStore.groups"
              item-key="id"
              handle=".drag-handle"
              class="space-y-2"
              ghost-class="opacity-45"
            >
              <template #item="{ element: group }">
                <div
                  :class="[
                    'flex flex-col gap-1.5 rounded border p-2.5 transition',
                    groupsStore.activeHighlightGroupId === group.id
                      ? 'border-cyan-400 bg-cyan-950/15'
                      : 'border-darkBorder bg-darkBg/60 hover:bg-[#12121e]/80 hover:border-[#222238]'
                  ]"
                >
                  
                  <!-- Group details & Drag Handle bar -->
                  <div class="flex items-center justify-between gap-1.5">
                    
                    <!-- Draggable handle -->
                    <button class="drag-handle cursor-grab active:cursor-grabbing text-slate-600 hover:text-slate-400">
                      <GripVertical class="h-3.5 w-3.5" />
                    </button>

                    <!-- Editable Group Title -->
                    <input
                      :value="group.name"
                      @input="e => groupsStore.updateGroupName(group.id, (e.target as HTMLInputElement).value)"
                      type="text"
                      class="min-w-0 flex-1 bg-transparent text-xs font-bold text-white focus:outline-none border-b border-transparent hover:border-slate-700 focus:border-cyan-400 px-1 py-0.5"
                    />

                    <!-- Colorpicker Trigger dot -->
                    <div class="relative group-picker-trigger flex-shrink-0">
                      <input
                        type="color"
                        :value="group.color"
                        @input="e => groupsStore.updateGroupColor(group.id, (e.target as HTMLInputElement).value)"
                        class="absolute inset-0 h-4 w-4 opacity-0 cursor-pointer"
                      />
                      <span
                        class="block h-4.5 w-4.5 rounded-full border border-black/40 shadow-sm"
                        :style="{ backgroundColor: group.color }"
                      ></span>
                    </div>

                  </div>

                  <!-- Actions / Word Count tag -->
                  <div class="flex items-center justify-between pt-1.5 border-t border-darkBorder/40">
                    <!-- Highlight Group trigger button -->
                    <button
                      @click="groupsStore.toggleHighlightGroup(group.id)"
                      :class="[
                        'text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded transition border',
                        groupsStore.activeHighlightGroupId === group.id
                          ? 'bg-cyan-500 text-black border-cyan-400 font-extrabold'
                          : 'bg-darkBg text-slate-400 border-darkBorder hover:text-slate-200'
                      ]"
                    >
                      {{ groupsStore.activeHighlightGroupId === group.id ? 'Filtered' : 'Filter Words' }}
                    </button>

                    <!-- Action count / Delete trash icon -->
                    <div class="flex items-center gap-2">
                      <span class="text-[10px] font-mono bg-darkBg border border-darkBorder px-1.5 py-0.5 rounded text-emerald-400 font-bold">
                        {{ getGroupWordCount(group.id) }} words
                      </span>
                      <button
                        @click="confirmDeleteGroup(group.id)"
                        class="text-slate-500 hover:text-red-400 transition"
                        title="Delete Group"
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                </div>
              </template>
            </draggable>
          </div>

          <!-- Bottom placeholder trigger -->
          <div class="p-3 bg-darkHeader border-t border-darkBorder">
            <button
              @click="promptNewGroup"
              class="w-full flex h-8 items-center justify-center gap-1.5 rounded border border-darkBorder hover:border-cyan-400/40 bg-darkBg text-slate-300 hover:text-white transition text-xs font-bold"
            >
              <Plus class="h-4 w-4" />
              <span>Add Rhyme Group</span>
            </button>
          </div>
        </aside>
      </transition>

    </div>

  </div>
</template>

<style>
/* CSS transition slide sidebar animation */
.sidebar-slide-enter-active,
.sidebar-slide-leave-active {
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}
.sidebar-slide-enter-from,
.sidebar-slide-leave-to {
  width: 0;
  opacity: 0;
}
</style>

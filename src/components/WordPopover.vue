<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed } from 'vue'
import { useFloating, offset, flip, shift, arrow } from '@floating-ui/vue'
import { useLyricsStore } from '../stores/lyrics'
import type { WordToken } from '../stores/lyrics'
import { useRhymeGroupsStore } from '../stores/rhymeGroups'
import { X, Sparkles, Plus, Trash2, Scissors, Clock, ArrowLeftRight } from '@lucide/vue'

const props = defineProps<{
  isOpen: boolean
  selectedTokens: WordToken[]
  anchorElement?: HTMLElement | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const lyricsStore = useLyricsStore()
const groupsStore = useRhymeGroupsStore()

// Navigation Tabs: 'style' | 'timing'
const activeTab = ref<'style' | 'timing'>('style')

// Local editor state
const selectedGroupId = ref<string | null>(null)
const selectedStyle = ref<'fill' | 'underline' | 'glow' | 'box'>('fill')
const intensity = ref(1.0)
const isCreatingNewGroup = ref(false)
const newGroupName = ref('')
const newGroupColor = ref('#00f0ff')

// Splits & Timing State
const splitTextInput = ref('')
const timeOffsetInput = ref(0) // seconds offset

// Preset neon colors for creating groups
const NEON_PRESETS = [
  '#00f0ff', '#39ff14', '#ff4757', '#bd42ff', '#ffb300',
  '#ff007f', '#00ffcc', '#df11ff', '#e0ff00', '#ff5e00'
]

// Single selection helpers
const isSingleWord = computed(() => props.selectedTokens.length === 1)
const singleWordToken = computed(() => isSingleWord.value ? props.selectedTokens[0] : null)

const activeLineTimestamp = computed(() => {
  if (props.selectedTokens.length === 0) return 0
  const lineIdx = props.selectedTokens[0].lineIndex
  return lyricsStore.lines[lineIdx]?.timestamp || 0
})

// Conversion rates
const FPS = 30
const frameDuration = 1 / FPS

const timeOffsetInFrames = computed({
  get: () => Math.round(timeOffsetInput.value * FPS),
  set: (frames) => {
    timeOffsetInput.value = Number((frames * frameDuration).toFixed(3))
  }
})

// Update local state when selections or open state changes
watch(
  () => props.isOpen,
  (open) => {
    if (open && props.selectedTokens.length > 0) {
      isCreatingNewGroup.value = false
      newGroupName.value = ''
      activeTab.value = 'style'
      
      const firstToken = props.selectedTokens[0]
      selectedGroupId.value = firstToken.groupId || (groupsStore.groups[0]?.id || null)
      selectedStyle.value = firstToken.highlightStyle
      intensity.value = firstToken.intensity
      
      // Timing setups
      if (isSingleWord.value && singleWordToken.value) {
        splitTextInput.value = singleWordToken.value.word
        timeOffsetInput.value = singleWordToken.value.timeOffset
      } else {
        splitTextInput.value = ''
        timeOffsetInput.value = 0
      }
    }
  },
  { immediate: true }
)

// Watch offset inputs to update the store reactively
watch(timeOffsetInput, (newOffset) => {
  if (isSingleWord.value && singleWordToken.value) {
    lyricsStore.updateWordTimeOffset(singleWordToken.value.id, newOffset)
  }
})

// Floating UI Setup
const floatingRef = ref<HTMLElement | null>(null)
const arrowRef = ref<HTMLElement | null>(null)

const virtualElement = computed(() => {
  return {
    getBoundingClientRect() {
      let selector = '.selected-in-range'
      if (props.anchorElement) {
        if (props.anchorElement.closest('.daw-block') || props.anchorElement.closest('#daw-grid-timeline')) {
          selector = '.daw-block.selected-in-range'
        } else {
          selector = 'span.word-token.selected-in-range'
        }
      }
      
      const elements = document.querySelectorAll(selector)
      if (elements.length === 0) {
        if (props.anchorElement) {
          return props.anchorElement.getBoundingClientRect()
        }
        return new DOMRect(0, 0, 0, 0)
      }
      
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      elements.forEach(el => {
        const rect = el.getBoundingClientRect()
        minX = Math.min(minX, rect.left)
        minY = Math.min(minY, rect.top)
        maxX = Math.max(maxX, rect.right)
        maxY = Math.max(maxY, rect.bottom)
      })
      
      return new DOMRect(minX, minY, maxX - minX, maxY - minY)
    }
  }
})

const { floatingStyles, middlewareData, placement } = useFloating(
  virtualElement,
  floatingRef,
  {
    placement: 'top',
    middleware: [
      offset(12),
      flip(),
      shift({ padding: 10 }),
      arrow({ element: arrowRef })
    ],
    whileElementsMounted: (_reference, _floating, update) => {
      window.addEventListener('resize', update)
      window.addEventListener('scroll', update, true)
      
      const observer = new MutationObserver(update)
      observer.observe(document.body, { attributes: true, subtree: true, childList: true })

      return () => {
        window.removeEventListener('resize', update)
        window.removeEventListener('scroll', update, true)
        observer.disconnect()
      }
    }
  }
)

const arrowStyle = computed(() => {
  if (!middlewareData.value.arrow) return {}
  const { x, y } = middlewareData.value.arrow
  const side = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left'
  }[placement.value.split('-')[0]] || 'bottom'

  return {
    left: x != null ? `${x}px` : '',
    top: y != null ? `${y}px` : '',
    [side]: '-4px'
  }
})

// Apply annotations
function applyAnnotation() {
  if (props.selectedTokens.length === 0) return
  const tokenIds = props.selectedTokens.map(t => t.id)
  lyricsStore.annotateWords(
    tokenIds,
    selectedGroupId.value,
    selectedStyle.value,
    intensity.value
  )
  emit('close')
}

// Clear annotations
function clearAnnotation() {
  if (props.selectedTokens.length === 0) return
  const tokenIds = props.selectedTokens.map(t => t.id)
  lyricsStore.clearAnnotations(tokenIds)
  emit('close')
}

// Word splitting action
function handleSplit() {
  if (!singleWordToken.value || !splitTextInput.value.trim()) return
  const parts = splitTextInput.value.trim().split(/\s+/)
  
  if (parts.length <= 1) {
    alert("Please enter spaces to split the word (e.g. 'Rhyme Forge')")
    return
  }
  
  lyricsStore.splitWordToken(singleWordToken.value.id, parts)
  emit('close')
}

// Timing frame adjustment helpers
function adjustOffsetFrames(delta: number) {
  timeOffsetInFrames.value = Math.max(0, timeOffsetInFrames.value + delta)
}

function handleCreateGroup() {
  if (!newGroupName.value.trim()) return
  const newGroup = groupsStore.addGroup(newGroupName.value.trim(), newGroupColor.value)
  selectedGroupId.value = newGroup.id
  isCreatingNewGroup.value = false
  newGroupName.value = ''
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    emit('close')
  }
}

function handleOutsideClick(e: MouseEvent) {
  if (!props.isOpen) return
  const target = e.target as HTMLElement
  if (floatingRef.value && floatingRef.value.contains(target)) return
  if (target.closest('.word-token')) return
  if (target.closest('.daw-block')) return
  if (target.closest('.daw-label')) return
  if (target.closest('.group-picker-trigger')) return
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
  document.addEventListener('mousedown', handleOutsideClick)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
  document.removeEventListener('mousedown', handleOutsideClick)
})
</script>

<template>
  <div
    v-if="isOpen && selectedTokens.length > 0"
    ref="floatingRef"
    :style="floatingStyles"
    class="z-50 w-80 rounded-lg border border-darkBorder bg-[#12121e] p-4 shadow-2xl transition-all duration-150 ease-out"
  >
    <!-- Arrow -->
    <div
      ref="arrowRef"
      class="floating-arrow border-b border-r border-darkBorder bg-[#12121e]"
      :style="arrowStyle"
    ></div>

    <!-- Header -->
    <div class="mb-3 flex items-center justify-between border-b border-[#252538] pb-2">
      <div class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
        <Sparkles class="h-3.5 w-3.5 text-cyan-400" />
        <span>Edit ({{ selectedTokens.length }} {{ selectedTokens.length === 1 ? 'word' : 'words' }})</span>
      </div>
      <button
        @click="emit('close')"
        class="rounded p-0.5 hover:bg-[#202030] text-slate-400 hover:text-slate-200 transition"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- Tabs Navigation (DAW-style subheader tabs) -->
    <div class="grid grid-cols-2 gap-1 bg-[#0c0c14] border border-darkBorder p-1 rounded mb-4 text-xs font-bold uppercase">
      <button
        @click="activeTab = 'style'"
        :class="[
          'py-1 rounded text-center transition',
          activeTab === 'style' ? 'bg-[#202035] text-cyan-400 border border-slate-700/50' : 'text-slate-500 hover:text-slate-300'
        ]"
      >
        <div class="flex items-center justify-center gap-1">
          <Sparkles class="h-3 w-3" /> Styles
        </div>
      </button>
      <button
        @click="activeTab = 'timing'"
        :class="[
          'py-1 rounded text-center transition',
          activeTab === 'timing' ? 'bg-[#202035] text-cyan-400 border border-slate-700/50' : 'text-slate-500 hover:text-slate-300'
        ]"
      >
        <div class="flex items-center justify-center gap-1">
          <Clock class="h-3 w-3" /> Timing & Split
        </div>
      </button>
    </div>

    <!-- TAB 1: STYLE ANNOTATION -->
    <div v-if="activeTab === 'style'" class="space-y-4 text-sm text-slate-300">
      
      <!-- Group Selection Grid -->
      <div v-if="!isCreatingNewGroup" class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Rhyme Group</label>
          <button
            @click="isCreatingNewGroup = true"
            class="flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold"
          >
            <Plus class="h-3 w-3" /> New
          </button>
        </div>

        <div class="grid grid-cols-5 gap-2 max-h-24 overflow-y-auto pr-1">
          <button
            v-for="group in groupsStore.groups"
            :key="group.id"
            @click="selectedGroupId = group.id"
            :class="[
              'relative flex h-8 items-center justify-center rounded border transition text-[11px] font-medium leading-none px-1',
              selectedGroupId === group.id
                ? 'border-slate-200 bg-[#202035] shadow'
                : 'border-[#222238] bg-[#0c0c14] hover:bg-[#161624] hover:border-[#30304a]'
            ]"
            :title="group.name"
          >
            <span
              class="h-3 w-3 rounded-full flex-shrink-0"
              :style="{ backgroundColor: group.color }"
            ></span>
            <span class="absolute bottom-0 right-0 h-1.5 w-1.5 rounded-full bg-slate-300" v-if="selectedGroupId === group.id"></span>
          </button>
        </div>
      </div>

      <!-- Quick Create Group Panel -->
      <div v-else class="space-y-2 rounded border border-[#2d2d46] bg-[#0c0c14] p-2.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Create Rhyme Group</div>
        <input
          v-model="newGroupName"
          type="text"
          placeholder="Group name (e.g. A-Rhyme)"
          class="w-full rounded border border-[#2d2d46] bg-[#161628] px-2 py-1 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          @keydown.enter="handleCreateGroup"
        />
        
        <div class="flex flex-wrap gap-1.5 pt-1">
          <button
            v-for="color in NEON_PRESETS"
            :key="color"
            @click="newGroupColor = color"
            type="button"
            :class="[
              'h-4 w-4 rounded-full border border-black/40 transition',
              newGroupColor === color ? 'ring-2 ring-white scale-110' : 'hover:scale-105'
            ]"
            :style="{ backgroundColor: color }"
          ></button>
        </div>

        <div class="flex justify-end gap-1.5 pt-1.5">
          <button
            @click="isCreatingNewGroup = false"
            class="rounded px-2 py-1 text-[10px] font-semibold text-slate-400 hover:bg-[#1a1a2e]"
          >
            Cancel
          </button>
          <button
            @click="handleCreateGroup"
            :disabled="!newGroupName.trim()"
            class="rounded bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:hover:bg-cyan-500 px-2 py-1 text-[10px] font-bold text-black"
          >
            Save Group
          </button>
        </div>
      </div>

      <!-- Highlight Style Selection -->
      <div class="space-y-1.5">
        <label class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Highlight Style</label>
        <div class="grid grid-cols-4 gap-1 text-[11px]">
          <button
            v-for="style in (['fill', 'underline', 'glow', 'box'] as const)"
            :key="style"
            @click="selectedStyle = style"
            :class="[
              'rounded border py-1.5 font-bold uppercase tracking-wide transition text-center',
              selectedStyle === style
                ? 'border-cyan-400 bg-cyan-950/40 text-cyan-400'
                : 'border-[#222238] bg-[#0c0c14] hover:bg-[#161624]'
            ]"
          >
            {{ style }}
          </button>
        </div>
      </div>

      <!-- Intensity Slider -->
      <div class="space-y-1.5">
        <div class="flex justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span>Highlight Intensity</span>
          <span class="text-cyan-400 font-mono">{{ Math.round(intensity * 100) }}%</span>
        </div>
        <input
          type="range"
          min="0.1"
          max="1.0"
          step="0.05"
          v-model.number="intensity"
          class="h-1 w-full cursor-pointer appearance-none rounded bg-[#202035] accent-cyan-400"
        />
      </div>

      <!-- Footer Buttons -->
      <div class="flex justify-between border-t border-[#252538] pt-3">
        <button
          @click="clearAnnotation"
          class="flex items-center gap-1.5 rounded border border-[#ef4444]/30 bg-[#ef4444]/10 hover:bg-[#ef4444]/25 px-3 py-1.5 text-xs font-bold text-[#ef4444] transition"
        >
          <Trash2 class="h-3.5 w-3.5" /> Clear
        </button>
        <button
          @click="applyAnnotation"
          class="rounded bg-cyan-400 hover:bg-cyan-300 px-4 py-1.5 text-xs font-black text-black shadow-lg shadow-cyan-950/20 transition hover:shadow-cyan-400/20"
        >
          Apply Effect
        </button>
      </div>

    </div>

    <!-- TAB 2: TIMING & SPLITTING -->
    <div v-else class="space-y-4 text-sm text-slate-300">
      
      <!-- Split Word Section (Single Select Only) -->
      <div class="space-y-2">
        <label class="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <Scissors class="h-3.5 w-3.5 text-indigo-400" />
          <span>Split Word into Rhyme Segments</span>
        </label>
        
        <div v-if="isSingleWord" class="space-y-2">
          <input
            v-model="splitTextInput"
            type="text"
            class="w-full rounded border border-[#2d2d46] bg-[#161628] px-2.5 py-1.5 text-xs font-bold text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            placeholder="Type spaces to split (e.g. Rhyme Forge)"
          />
          <div class="text-[10px] text-slate-400 leading-relaxed">
            Enter spaces to partition this word. For example, <code class="text-cyan-400 bg-darkBg px-1 py-0.5 rounded font-mono">RhymeForge</code> split as <code class="text-cyan-400 bg-darkBg px-1 py-0.5 rounded font-mono">Rhyme Forge</code> converts into two independent, timing-staggered lyric tokens.
          </div>
          <button
            @click="handleSplit"
            class="w-full flex items-center justify-center gap-1.5 rounded bg-indigo-500 hover:bg-indigo-400 px-3 py-1.5 text-xs font-bold text-white transition"
          >
            <ArrowLeftRight class="h-3.5 w-3.5" /> Perform Word Split
          </button>
        </div>
        
        <div v-else class="rounded border border-yellow-500/20 bg-yellow-500/5 p-2 text-xs text-yellow-500/90 leading-relaxed">
          Splitting is disabled for multi-word selections. Select a single word to split it.
        </div>
      </div>

      <!-- Precise Time / Frame Offset Adjustments -->
      <div class="space-y-3.5 border-t border-[#252538] pt-3">
        <label class="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <Clock class="h-3.5 w-3.5 text-cyan-400" />
          <span>Timing Frame Offset</span>
        </label>

        <div v-if="isSingleWord" class="space-y-3">
          <!-- Text Readouts -->
          <div class="flex justify-between items-end">
            <div class="flex flex-col">
              <span class="text-[10px] text-slate-500 font-bold uppercase">Relative Offset</span>
              <span class="text-cyan-400 font-mono font-bold text-sm">{{ timeOffsetInput.toFixed(3) }}s</span>
            </div>
            <div class="flex flex-col items-center">
              <span class="text-[10px] text-slate-500 font-bold uppercase">Frame (30fps)</span>
              <span class="text-indigo-400 font-mono font-bold text-sm"># {{ timeOffsetInFrames }}</span>
            </div>
            <div class="flex flex-col items-end">
              <span class="text-[10px] text-slate-500 font-bold uppercase">Absolute Time</span>
              <span class="text-emerald-400 font-mono font-bold text-sm">
                {{ (activeLineTimestamp + timeOffsetInput).toFixed(3) }}s
              </span>
            </div>
          </div>

          <!-- Slider -->
          <input
            type="range"
            min="0"
            max="4.0"
            step="0.033"
            v-model.number="timeOffsetInput"
            class="h-1 w-full cursor-pointer appearance-none rounded bg-[#202035] accent-cyan-400"
          />

          <!-- Stagger/Step Fine-tuning controls -->
          <div class="grid grid-cols-4 gap-1 text-[10px] font-bold font-mono">
            <button
              @click="adjustOffsetFrames(-10)"
              class="rounded border border-darkBorder bg-[#0c0c14] hover:bg-[#161624] py-1 text-center text-slate-400"
              title="-10 Frames (-0.33s)"
            >
              -10f
            </button>
            <button
              @click="adjustOffsetFrames(-1)"
              class="rounded border border-darkBorder bg-[#0c0c14] hover:bg-[#161624] py-1 text-center text-slate-400"
              title="-1 Frame (-0.03s)"
            >
              -1f
            </button>
            <button
              @click="adjustOffsetFrames(1)"
              class="rounded border border-darkBorder bg-[#0c0c14] hover:bg-[#161624] py-1 text-center text-slate-400"
              title="+1 Frame (+0.03s)"
            >
              +1f
            </button>
            <button
              @click="adjustOffsetFrames(10)"
              class="rounded border border-darkBorder bg-[#0c0c14] hover:bg-[#161624] py-1 text-center text-slate-400"
              title="+10 Frames (+0.33s)"
            >
              +10f
            </button>
          </div>
        </div>

        <div v-else class="rounded border border-yellow-500/20 bg-yellow-500/5 p-2 text-xs text-yellow-500/90 leading-relaxed">
          Frame-timing adjustment is only supported for a single selected word segment.
        </div>
      </div>

      <!-- Close Action -->
      <div class="border-t border-[#252538] pt-3 flex justify-end">
        <button
          @click="emit('close')"
          class="rounded bg-cyan-400 hover:bg-cyan-300 px-5 py-1.5 text-xs font-black text-black transition"
        >
          Done
        </button>
      </div>

    </div>

  </div>
</template>

<style scoped>
/* Custom styled range slider track and thumb */
input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #22d3ee;
  cursor: pointer;
  box-shadow: 0 0 4px rgba(34, 211, 238, 0.5);
}

input[type="range"]::-moz-range-thumb {
  width: 10px;
  height: 10px;
  border: 0;
  border-radius: 50%;
  background: #22d3ee;
  cursor: pointer;
  box-shadow: 0 0 4px rgba(34, 211, 238, 0.5);
}
</style>

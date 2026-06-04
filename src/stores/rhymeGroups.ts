import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface RhymeGroup {
  id: string
  name: string
  color: string // hex
}

const DEFAULT_GROUPS: RhymeGroup[] = [
  { id: 'cyan', name: 'Cyan Rhymes', color: '#00f0ff' },
  { id: 'green', name: 'Acid Green Scheme', color: '#39ff14' },
  { id: 'coral', name: 'Hot Coral Flow', color: '#ff4757' },
  { id: 'violet', name: 'Purple Cadence', color: '#bd42ff' },
  { id: 'amber', name: 'Amber Ending', color: '#ffb300' },
]

export const useRhymeGroupsStore = defineStore('rhymeGroups', () => {
  const groups = ref<RhymeGroup[]>([...DEFAULT_GROUPS])
  const activeHighlightGroupId = ref<string | null>(null)

  function addGroup(name: string, color: string) {
    const id = 'rg-' + Math.random().toString(36).substring(2, 9)
    const newGroup = { id, name, color }
    groups.value.push(newGroup)
    return newGroup
  }

  function deleteGroup(id: string) {
    groups.value = groups.value.filter(g => g.id !== id)
    if (activeHighlightGroupId.value === id) {
      activeHighlightGroupId.value = null
    }
  }

  function updateGroupName(id: string, name: string) {
    const group = groups.value.find(g => g.id === id)
    if (group) {
      group.name = name
    }
  }

  function updateGroupColor(id: string, color: string) {
    const group = groups.value.find(g => g.id === id)
    if (group) {
      group.color = color
    }
  }

  function toggleHighlightGroup(id: string) {
    if (activeHighlightGroupId.value === id) {
      activeHighlightGroupId.value = null
    } else {
      activeHighlightGroupId.value = id
    }
  }

  return {
    groups,
    activeHighlightGroupId,
    addGroup,
    deleteGroup,
    updateGroupName,
    updateGroupColor,
    toggleHighlightGroup,
  }
})

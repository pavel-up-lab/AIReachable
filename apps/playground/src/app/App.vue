<script setup lang="ts">
import ProjectDeskPage from '../pages/project-desk/ui/ProjectDeskPage.vue'
import { createPlaygroundOptions } from './providers/integration'
import { capabilities } from '../features/project-actions'

const modelConfig = (() => {
  try {
    return { options: createPlaygroundOptions(capabilities), error: null }
  } catch (error) {
    return { options: null, error: error instanceof Error ? error.message : 'Invalid model configuration' }
  }
})()
</script>

<template>
  <ProjectDeskPage v-if="modelConfig.options" :runtime-options="modelConfig.options" />
  <main v-else role="alert">Model configuration error: {{ modelConfig.error }}</main>
</template>

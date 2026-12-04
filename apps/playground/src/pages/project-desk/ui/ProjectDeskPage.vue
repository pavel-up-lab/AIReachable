<script setup lang="ts">
import { computed, ref } from 'vue'
import { resetDemo, state, type Project } from '../../../entities/project'
import { useAssistant } from '../../../features/assistant'
import type { RuntimeOptions } from '@capability-runtime/core'

const props = defineProps<{ runtimeOptions: RuntimeOptions }>()
const prompt = ref('Open Atlas launch, change its status to Done, add a task named Publish release notes, then submit it to the mock API.')
// The composable owns the runtime, action state, and cancellation on scope disposal.
const { status, busy, error, request, confirm, reject } = useAssistant(props.runtimeOptions)
const showStatus = ref(true)
const result = computed(() => showStatus.value ? status.value : null)
const visibleError = computed(() => showStatus.value ? error.value : null)
const active = computed<Project | undefined>(() => state.projects.find((item) => item.id === state.selectedId))
const progress = computed(() => result.value && 'completed' in result.value ? result.value.completed.length : 0)

async function requestPlan(): Promise<void> {
  showStatus.value = true
  try {
    await request(prompt.value)
  } catch { /* The composable exposes the error to the alert below. */ }
}

async function confirmPlan(): Promise<void> {
  try {
    await confirm()
  } catch { /* The composable exposes the error to the alert below. */ }
}

function reset(): void {
  if (busy.value || result.value?.status === 'pending') return
  resetDemo()
  showStatus.value = false
}
</script>

<template>
  <div class="shell">
    <header class="topbar">
      <div class="brand"><span class="mark">◆</span><span>Project desk <small>AIREACHABLE PLAYGROUND</small></span></div>
      <span class="environment">SYNTHETIC DATA · PUBLIC MOCK API</span>
    </header>
    <main>
      <div class="intro">
        <div><p class="eyebrow">WORKSPACE / PROJECTS</p><h1>{{ active ? active.name : 'Your projects' }}</h1>
          <p class="muted">{{ active ? active.summary : 'A small fictional workspace for testing model-planned actions.' }}</p></div>
        <button v-if="active" class="secondary" @click="state.selectedId = null">← All projects</button>
      </div>
      <div class="layout">
        <section class="workspace card">
          <template v-if="!active">
            <div class="section-head"><h2>Projects</h2><span>{{ state.projects.length }} active</span></div>
            <button v-for="item in state.projects" :key="item.id" class="project-row" @click="state.selectedId = item.id">
              <span class="project-icon">{{ item.name[0] }}</span><span class="project-info"><strong>{{ item.name }}</strong><small>{{ item.summary }}</small></span>
              <span class="badge">{{ item.details.status }}</span><span class="arrow">→</span>
            </button>
          </template>
          <template v-else>
            <div class="section-head"><h2>Project details</h2><span class="badge">{{ active.details.status }}</span></div>
              <div class="fields"><div><span class="label">Owner</span><strong>{{ active.details.owner }}</strong></div>
               <div><span class="label">Status</span><strong>{{ active.details.status }}</strong></div>
              <div><span class="label">Mock acknowledgements</span><strong>{{ active.acknowledgedRequests }} (not saved)</strong></div></div>
            <div class="section-head task-head"><h2>Tasks</h2><span>{{ active.tasks.length }} items</span></div>
            <ul class="tasks"><li v-for="task in active.tasks" :key="task.id"><span class="check">○</span>{{ task.title }}</li></ul>
          </template>
          <p v-if="state.lastResponse" class="saved">{{ state.lastResponse }}</p>
        </section>
        <aside class="assistant card">
          <div class="section-head"><div><p class="eyebrow">MODEL-PLANNED ACTIONS</p><h2>Assistant</h2></div><span class="pulse">● local endpoint</span></div>
          <label for="prompt" class="label">What would you like to do?</label>
          <textarea id="prompt" v-model="prompt" rows="4" :disabled="busy || result?.status === 'pending'" />
           <div class="actions"><button class="primary" :disabled="busy || result?.status === 'pending' || !prompt.trim()" @click="requestPlan">{{ busy ? 'Working…' : 'Plan & run' }}</button>
            <button class="secondary" :disabled="busy || result?.status === 'pending'" @click="reset">Reset sample</button></div>
          <p class="hint">Prompts go to the app-configured model endpoint (local Vite proxy by default). Only after confirmation, fictional project data is POSTed to the public <a href="https://jsonplaceholder.typicode.com/guide/" target="_blank" rel="noopener noreferrer">JSONPlaceholder</a> API. It does not persist writes. Never enter real data here.</p>
          <div class="divider"></div>
          <h3>Registered capabilities <small>both screens</small></h3>
          <ul class="capabilities"><li v-for="capability in runtimeOptions.capabilities" :key="capability.name"><code>{{ capability.name }}</code><span>{{ capability.effect }} · {{ capability.confirmation === 'none' ? 'automatic' : 'confirm' }}</span></li></ul>
          <div class="divider"></div>
          <h3>Plan progress</h3>
          <p v-if="!result" class="muted">No plan yet. Try the sample prompt above.</p>
          <template v-else>
            <p class="status">Status: <strong>{{ result.status }}</strong> · {{ progress }} completed</p>
            <ol v-if="'completed' in result" class="steps"><li v-for="entry in result.completed" :key="entry.index">✓ {{ entry.step.capability }} <code>{{ JSON.stringify(entry.step.args) }}</code></li></ol>
            <ol v-if="result.status === 'pending'" class="steps"><li v-for="(step, index) in result.plan.slice(result.pending.index + 1)" :key="index">Next: {{ step.capability }} <code>{{ JSON.stringify(step.args) }}</code></li></ol>
            <div v-if="result.status === 'pending'" class="pending">
              <strong>Send fictional project data to JSONPlaceholder?</strong>
              <p>Effect: {{ result.effect }} · step {{ result.pending.index + 1 }} of {{ result.plan.length }}</p>
              <code>{{ result.pending.step.capability }} {{ JSON.stringify(result.pending.step.args) }}</code>
              <p class="hint">Confirm sends a real HTTP POST to a third-party mock service. The response is simulated; nothing is stored. Reject stops the plan. Editing the project before confirming makes it stale.</p>
              <div class="actions"><button class="primary" :disabled="busy" @click="confirmPlan">Send to mock API</button><button class="secondary" :disabled="busy" @click="reject">Reject</button></div>
            </div>
            <p v-if="result.status === 'failed'" class="failure">Step {{ result.failed.index + 1 }} failed: {{ result.failed.reason }}{{ result.failed.outcomeUnknown ? ' — outcome unknown; inspect state before retrying.' : '' }}</p>
            <p v-if="result.status === 'planner_error' || result.status === 'invalid_plan'" class="failure">{{ result.status === 'planner_error' ? 'Planner unavailable or response failed. Check the local endpoint.' : 'The model returned an invalid plan; no further actions ran.' }}</p>
            <p v-if="result.status === 'stale_planning'" class="failure">The project changed while the model was planning. No actions ran; review the current state and try again.</p>
            <p v-if="result.status === 'context_error'" class="failure">The application could not provide a valid state snapshot. No actions ran.</p>
            <p v-if="result.status === 'no_changes'" class="muted">No changes were proposed.</p>
            <p v-if="result.status === 'rejected'" class="muted">Rejected {{ result.declined.step.capability }}; remaining steps did not run.</p>
            <p v-if="'unattempted' in result && result.unattempted.length" class="muted">{{ result.unattempted.length }} step(s) not yet executed.</p>
          </template>
          <p v-if="visibleError" class="failure" role="alert">{{ visibleError.message }}</p>
        </aside>
      </div>
    </main>
  </div>
</template>

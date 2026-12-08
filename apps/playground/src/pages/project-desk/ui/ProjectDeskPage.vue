<script setup lang="ts">
import {
  computed,
  effectScope,
  onUnmounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { useI18n } from 'vue-i18n'
import {
  createProject,
  deleteProject,
  resetDemo,
  showProjects,
  state,
  table,
  updateProject,
  visibleProjects,
} from '../../../entities/project'
import type { Project, ProjectInput, ProjectStatus } from '../../../entities/project'
import { useAssistant } from '../../../features/assistant'
import type { RuntimeOptions } from '@aireachable/core'
import { registerPlanTools } from '@aireachable/webmcp'
import { externalPlanOptions } from '../../../app/providers/integration'
import { connectBrowserBridge } from '../../../app/bridge'

const props = defineProps<{ runtimeOptions: RuntimeOptions | null }>()
const emit = defineEmits<{ modelBusyChange: [busy: boolean] }>()
const { t } = useI18n({ useScope: 'global' })
const statusLabel = (value: ProjectStatus) =>
  t(value === 'Planning' ? 'planning' : value === 'Done' ? 'done' : 'inProgress')
const statuses: ProjectStatus[] = ['Planning', 'In progress', 'Done']
const prompt = ref(t('samplePrompt'))
const elapsedMs = ref<number | null>(null)
type Assistant = ReturnType<typeof useAssistant>
const assistant = shallowRef<Assistant | null>(null)
const externalScope = effectScope()
const externalAssistant = externalScope.run(() => useAssistant(externalPlanOptions))!
const currentAssistant = shallowRef<Assistant>(externalAssistant)
let externalActive = true
let externalRegistration: AbortController | null = null
const bridgeCode = ref('')
const bridgeError = ref('')
let closeBridge: (() => void) | null = null

function disconnectBridge(): void {
  closeBridge?.()
  closeBridge = null
  bridgeCode.value = ''
  bridgeError.value = ''
}

function connectBridge(): void {
  if (closeBridge || busy.value || status.value?.status === 'pending') return

  bridgeError.value = ''
  closeBridge = connectBrowserBridge(
    async (name, args, signal) => {
      if (
        !externalActive ||
        busy.value ||
        status.value?.status === 'pending' ||
        !externalPlanOptions.capabilities.some((capability) => capability.name === name)
      ) {
        throw new Error('Bridge unavailable')
      }

      currentAssistant.value = externalAssistant
      showStatus.value = true
      noticeKey.value = ''
      elapsedMs.value = null

      const cancel = () => externalAssistant.cancel()
      signal.addEventListener('abort', cancel, { once: true })
      if (signal.aborted) {
        signal.removeEventListener('abort', cancel)
        throw new Error('Bridge call cancelled')
      }

      let submitted
      try {
        submitted = await externalAssistant.submit({
          steps: [{ capability: name, args }],
        })
      } finally {
        signal.removeEventListener('abort', cancel)
        if (signal.aborted && externalAssistant.pending.value) {
          externalAssistant.reject()
        }
      }

      if (signal.aborted) {
        throw new Error('Bridge call cancelled')
      }

      return {
        status: submitted.status,
        completedCount: submitted.completed.length,
        unattemptedCount: submitted.unattempted.length,
        ...(submitted.status === 'failed' && submitted.failed.outcomeUnknown
          ? { outcomeUnknown: true }
          : {}),
      }
    },
    (code) => {
      bridgeCode.value = code
    },
    () => {
      closeBridge = null
      bridgeCode.value = ''
      bridgeError.value = t('bridgeDisconnected')
    },
    externalAssistant.describe().capabilities,
  )
}

void registerPlanTools({
  describe: () => externalAssistant.describe(),
  submit: async (proposal, signal, expectedContext) => {
    if (
      !externalActive ||
      signal.aborted ||
      busy.value ||
      status.value?.status === 'pending'
    ) {
      throw new Error('tool unavailable')
    }

    currentAssistant.value = externalAssistant
    showStatus.value = true
    noticeKey.value = ''
    elapsedMs.value = null

    const cancel = () => externalAssistant.cancel()
    signal.addEventListener('abort', cancel, { once: true })

    try {
      return await externalAssistant.submit(proposal, expectedContext)
    } finally {
      signal.removeEventListener('abort', cancel)
      if (signal.aborted && externalAssistant.pending.value) {
        externalAssistant.reject()
      }
    }
  },
}).then((controller) => {
  if (externalActive) externalRegistration = controller
  else controller?.abort()
})

onUnmounted(() => {
  disconnectBridge()
  externalActive = false
  externalRegistration?.abort()
  externalAssistant.cancel()
  if (externalAssistant.pending.value) externalAssistant.reject()
  externalScope.stop()
})

watch(
  () => props.runtimeOptions,
  (options, _, onCleanup) => {
    if (!options) {
      assistant.value = null
      return
    }

    const scope = effectScope()
    const instance = scope.run(() => useAssistant(options))!
    assistant.value = instance
    currentAssistant.value = instance
    elapsedMs.value = null

    onCleanup(() => {
      instance.cancel()
      if (instance.pending.value) instance.reject()
      if (currentAssistant.value === instance)
        currentAssistant.value = externalAssistant
      scope.stop()
    })
  },
  { immediate: true },
)

const status = computed(() => currentAssistant.value.status.value)
const busy = computed(
  () => externalAssistant.busy.value || (assistant.value?.busy.value ?? false),
)
const error = computed(() => currentAssistant.value.error.value)
watch(
  [busy, status],
  ([working, current]) =>
    emit('modelBusyChange', working || current?.status === 'pending'),
  { immediate: true },
)
const showStatus = ref(true)
const result = computed(() => (showStatus.value ? status.value : null))
const active = computed(() =>
  state.projects.find((item) => item.id === state.selectedId),
)
const rows = computed(visibleProjects)

const emptyForm = (): ProjectInput => ({
  name: '',
  summary: '',
  owner: '',
  status: 'Planning',
  dueDate: '',
})
const form = reactive<ProjectInput>(emptyForm())
const editingId = ref<string | null>(null)
const formOpen = ref(false)
const formError = ref('')
const deleteTarget = ref<Project | null>(null)
const noticeKey = ref('')

function openCreate(): void {
  Object.assign(form, emptyForm())
  editingId.value = null
  formError.value = ''
  formOpen.value = true
}

function openEdit(item: Project): void {
  Object.assign(form, {
    name: item.name,
    summary: item.summary,
    owner: item.owner,
    status: item.status,
    dueDate: item.dueDate,
  })
  editingId.value = item.id
  formError.value = ''
  formOpen.value = true
}

function saveForm(): void {
  if (busy.value || result.value?.status === 'pending') {
    formError.value = t('resolvePlan')
    return
  }

  formError.value = ''
  const input: ProjectInput = {
    name: form.name.trim(),
    summary: form.summary.trim(),
    owner: form.owner.trim(),
    status: form.status,
    dueDate: form.dueDate,
  }

  try {
    if (editingId.value) {
      updateProject(editingId.value, input)
      noticeKey.value = 'updated'
    } else {
      const created = createProject(input)
      state.selectedId = created.id
      noticeKey.value = 'created'
    }

    formOpen.value = false
  } catch {
    formError.value = t('formError')
  }
}

function removeProject(): void {
  if (!deleteTarget.value) return
  if (busy.value || result.value?.status === 'pending') return

  deleteProject(deleteTarget.value.id)
  deleteTarget.value = null
  noticeKey.value = 'deleted'
}

async function requestPlan(): Promise<void> {
  if (!assistant.value || busy.value || status.value?.status === 'pending') return

  currentAssistant.value = assistant.value
  showStatus.value = true
  noticeKey.value = ''
  elapsedMs.value = null
  const startedAt = performance.now()

  try {
    await assistant.value.request(prompt.value, { includeDescription: true })
  } catch {
    /* Exposed by the composable. */
  } finally {
    // Excludes browser automation and setup; includes planning and automatic execution.
    elapsedMs.value = performance.now() - startedAt
  }
}

async function confirmPlan(): Promise<void> {
  try {
    await currentAssistant.value.confirm()
  } catch {
    /* Exposed by the composable. */
  }
}

function rejectPlan(): void {
  currentAssistant.value.reject()
}

function reset(): void {
  if (busy.value || result.value?.status === 'pending') return

  resetDemo()
  formOpen.value = false
  deleteTarget.value = null
  showStatus.value = false
  elapsedMs.value = null
  noticeKey.value = 'restored'
}
</script>

<template>
  <div class="demo-app">
    <section class="bridge-setup card" aria-labelledby="bridge-title">
      <div class="model-setup-heading">
        <div>
          <h2 id="bridge-title">{{ t('bridgeTitle') }}</h2>
          <p class="hint">{{ t('bridgeHint') }}</p>
        </div>
        <span class="connection-state" :class="{ connected: !!bridgeCode }">
          {{ t(bridgeCode ? 'bridgeConnected' : 'bridgeNotConnected') }}
        </span>
      </div>
      <ol class="bridge-instructions">
        <li>
          {{ t('bridgeStartServer') }}
          <code>corepack pnpm --filter @aireachable/playground mcp:bridge</code>
        </li>
        <li>{{ t('bridgeEnableTab') }}</li>
      </ol>
      <div class="actions">
        <button
          v-if="!closeBridge"
          type="button"
          class="secondary"
          :disabled="busy || result?.status === 'pending'"
          @click="connectBridge"
        >
          {{ t('bridgeConnect') }}
        </button>
        <button v-else type="button" class="secondary" @click="disconnectBridge">
          {{ t('bridgeDisconnect') }}
        </button>
      </div>
      <p v-if="bridgeCode" class="status">
        {{ t('bridgeCode') }}: <code>{{ bridgeCode }}</code>
      </p>
      <p v-if="bridgeError" class="failure" role="alert">{{ bridgeError }}</p>
      <div class="bridge-clients">
        <div>
          <h3>{{ t('bridgeOpenCodeTitle') }}</h3>
          <ol class="bridge-instructions">
            <li>
              {{ t('bridgeOpenCodePair') }}
              <code
                >PLAYGROUND_PAIR_CODE_FILE=/tmp/opencode/aireachable-playground-pair
                corepack pnpm --filter @aireachable/playground-mcp bridge:pair --
                {{ bridgeCode || 'YOUR_ONE_TIME_CODE' }}</code
              >
              <span v-if="!bridgeCode">{{ t('bridgeOpenCodeReplace') }}</span>
            </li>
            <li>
              {{ t('bridgeOpenCodeEnable') }}
              <code>opencode.jsonc → "disabled": false</code>
            </li>
            <li>{{ t('bridgeOpenCodeConnect') }}</li>
          </ol>
        </div>
        <div>
          <h3>{{ t('bridgeDemoClientTitle') }}</h3>
          <p class="hint">{{ t('bridgeStartClient') }}</p>
          <code>corepack pnpm --filter @aireachable/playground mcp:bridge:client</code>
          <p class="hint">{{ t('bridgeEnterCode') }}</p>
        </div>
      </div>
      <p class="hint">{{ t('bridgeApprovalHint') }}</p>
    </section>
    <div class="demo-content">
      <div class="intro">
        <div>
          <p class="eyebrow">{{ t('workspace') }}</p>
          <h1>{{ active ? active.name : t('projects') }}</h1>
          <p class="muted">{{ t('intro') }}</p>
        </div>
        <div class="actions">
          <button v-if="active" class="secondary" @click="showProjects">
            {{ t('back') }}
          </button>
          <button
            class="primary"
            :disabled="busy || result?.status === 'pending'"
            @click="openCreate"
          >
            {{ t('newProject') }}
          </button>
        </div>
      </div>
      <p v-if="noticeKey" class="notice" role="status">{{ t(noticeKey) }}</p>
      <div class="layout">
        <section class="workspace card">
          <div class="section-head">
            <div>
              <p class="eyebrow">{{ t('yourWorkspace') }}</p>
              <h2>{{ t(active ? 'overview' : 'records') }}</h2>
            </div>
            <span>{{ t('projectCount', { count: state.projects.length }) }}</span>
          </div>
          <template v-if="!active">
            <div class="toolbar">
              <label class="sr-only" for="project-search">{{ t('searchLabel') }}</label>
              <input
                id="project-search"
                v-model="table.query"
                type="search"
                :placeholder="t('search')"
              />
              <label class="sr-only" for="status-filter">{{ t('filterLabel') }}</label>
              <select id="status-filter" v-model="table.filter">
                <option value="All">{{ t('all') }}</option>
                <option v-for="item in statuses" :key="item" :value="item">
                  {{ statusLabel(item) }}
                </option>
              </select>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{{ t('project') }}</th>
                    <th>{{ t('owner') }}</th>
                    <th>{{ t('status') }}</th>
                    <th>{{ t('due') }}</th>
                    <th>{{ t('actions') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in rows" :key="item.id">
                    <td>
                      <button class="table-link" @click="state.selectedId = item.id">
                        {{ item.name }}</button><small>{{ item.summary }}</small>
                    </td>
                    <td>{{ item.owner }}</td>
                    <td>
                      <span
                        class="badge"
                        :class="item.status.toLowerCase().replace(' ', '-')"
                        >{{ statusLabel(item.status) }}</span
                      >
                    </td>
                    <td>{{ item.dueDate }}</td>
                    <td>
                      <div class="row-actions">
                        <button
                          class="text-button"
                          :disabled="busy || result?.status === 'pending'"
                          :aria-label="t('editNamed', { name: item.name })"
                          @click="openEdit(item)"
                        >
                          {{ t('edit') }}
                        </button>
                        <button
                          class="text-button danger"
                          :disabled="busy || result?.status === 'pending'"
                          :aria-label="t('deleteNamed', { name: item.name })"
                          @click="deleteTarget = item"
                        >
                          {{ t('delete') }}
                        </button>
                      </div>
                    </td>
                  </tr>
                  <tr v-if="!rows.length">
                    <td colspan="5" class="empty">{{ t('noRows') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <template v-else>
            <div class="detail-title">
              <div>
                <span
                  class="badge"
                  :class="active.status.toLowerCase().replace(' ', '-')"
                  >{{ statusLabel(active.status) }}</span
                >
                <p>{{ active.summary }}</p>
              </div>
              <div class="row-actions">
                <button
                  class="secondary"
                  :disabled="busy || result?.status === 'pending'"
                  @click="openEdit(active)"
                >
                  {{ t('editProject') }}</button><button
                  class="secondary danger"
                  :disabled="busy || result?.status === 'pending'"
                  @click="deleteTarget = active"
                >
                  {{ t('delete') }}
                </button>
              </div>
            </div>
            <div class="fields">
              <div>
                <span class="label">{{ t('owner') }}</span><strong>{{
                  active.owner
                }}</strong>
              </div>
              <div>
                <span class="label">{{ t('dueDate') }}</span><strong>{{
                  active.dueDate
                }}</strong>
              </div>
              <div>
                <span class="label">{{ t('recordId') }}</span><strong>{{
                  active.id
                }}</strong>
              </div>
            </div>
            <div class="section-head task-head">
              <h2>{{ t('tasks') }}</h2>
              <span>{{ t('taskCount', { count: active.tasks.length }) }}</span>
            </div>
            <ul v-if="active.tasks.length" class="tasks">
              <li v-for="task in active.tasks" :key="task.id">
                <span class="check">○</span>{{ task.title }}
              </li>
            </ul>
            <p v-else class="muted">{{ t('noTasks') }}</p>
          </template>
        </section>
        <aside class="assistant card">
          <div class="section-head">
            <div>
              <p class="eyebrow">{{ t('assistantEyebrow') }}</p>
              <h2>{{ t('assistant') }}</h2>
            </div>
            <span class="pulse">{{
              t(assistant ? 'modelConnected' : 'modelDisconnected')
            }}</span>
          </div>
          <label for="prompt" class="label">{{ t('promptLabel') }}</label>
          <textarea
            id="prompt"
            v-model="prompt"
            rows="4"
            :disabled="busy || result?.status === 'pending'"
          />
          <div class="actions">
            <button
              class="primary"
              :disabled="
                !assistant || busy || result?.status === 'pending' || !prompt.trim()
              "
              @click="requestPlan"
            >
              {{ t(busy ? 'working' : 'planRun') }}
            </button>
            <button
              class="secondary"
              :disabled="busy || result?.status === 'pending'"
              @click="reset"
            >
              {{ t('reset') }}
            </button>
          </div>
          <p v-if="!assistant" class="hint">{{ t('modelRequired') }}</p>
          <p class="hint">{{ t('webmcpHint') }}</p>
          <p class="hint">{{ t('assistantHint') }}</p>
          <div class="divider"></div>
          <h3>{{ t('capabilities') }}</h3>
          <ul class="capabilities">
            <li
              v-for="capability in externalPlanOptions.capabilities"
              :key="capability.name"
            >
              <code>{{ capability.name }}</code><span>{{
                t(capability.confirmation === 'none' ? 'automatic' : 'confirm')
              }}</span>
            </li>
          </ul>
          <div class="divider"></div>
          <h3>{{ t('progress') }}</h3>
          <p v-if="elapsedMs !== null" class="status" role="status">
            {{ t('elapsedTime', { seconds: (elapsedMs / 1000).toFixed(2) }) }}
          </p>
          <p v-if="!result" class="muted">{{ t('noPlan') }}</p>
          <template v-else>
            <p class="status">
              {{ t('status') }}: <strong>{{ result.status }}</strong> ·
              {{ t('completedCount', { count: result.completed.length }) }}
            </p>
            <div
              v-if="'description' in result && result.description"
              class="plan-description"
            >
              <strong>{{ t('planDescription') }}</strong>
              <p>{{ result.description }}</p>
            </div>
            <ol v-if="result.completed.length" class="steps">
              <li v-for="entry in result.completed" :key="entry.index">
                ✓ {{ entry.step.capability }}
              </li>
            </ol>
            <div v-if="result.status === 'pending'" class="pending">
              <strong>{{ t('approveQuestion') }}</strong>
              <p>
                {{
                  t('stepOf', {
                    index: result.pending.index + 1,
                    total: result.plan.length,
                  })
                }}
                · {{ result.pending.step.capability }}
              </p>
              <code>{{ JSON.stringify(result.pending.step.args) }}</code>
              <p class="hint">{{ t('reviewHint') }}</p>
              <div class="actions">
                <button class="primary" :disabled="busy" @click="confirmPlan">
                  {{ t('approve') }}</button><button
                  class="secondary"
                  :disabled="busy"
                  @click="rejectPlan"
                >
                  {{ t('reject') }}
                </button>
              </div>
            </div>
            <p v-if="result.status === 'failed'" class="failure">
              {{
                t('failedStep', {
                  index: result.failed.index + 1,
                  reason: t(`reason.${result.failed.reason}`),
                })
              }}{{ result.failed.outcomeUnknown ? t('unknownOutcome') : '' }}
            </p>
            <p
              v-if="
                result.status === 'planner_error' || result.status === 'invalid_plan'
              "
              class="failure"
            >
              {{
                t(result.status === 'planner_error' ? 'plannerError' : 'invalidPlan')
              }}
            </p>
            <p v-if="result.status === 'stale_planning'" class="failure">
              {{ t('stalePlanning') }}
            </p>
            <p v-if="result.status === 'context_error'" class="failure">
              {{ t('contextError') }}
            </p>
            <p v-if="result.status === 'no_changes'" class="muted">
              {{ t('noChanges') }}
            </p>
            <p v-if="result.status === 'rejected'" class="muted">
              {{ t('rejected', { name: result.declined.step.capability }) }}
            </p>
            <p v-if="result.unattempted.length" class="muted">
              {{ t('unattempted', { count: result.unattempted.length }) }}
            </p>
          </template>
          <p v-if="showStatus && error" class="failure" role="alert">
            {{ error.message }}
          </p>
        </aside>
      </div>
    </div>
    <div v-if="formOpen" class="modal-backdrop" @click.self="formOpen = false">
      <section
        class="modal card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="form-title"
      >
        <div class="section-head">
          <h2 id="form-title">
            {{ t(editingId ? 'editProject' : 'newProjectTitle') }}
          </h2>
          <button
            class="text-button"
            :aria-label="t('closeForm')"
            @click="formOpen = false"
          >
            ✕
          </button>
        </div>
        <form @submit.prevent="saveForm">
          <div class="form-grid">
            <label class="full"
              >{{ t('projectName') }}
              <input
                v-model="form.name"
                required
                maxlength="120"
                :placeholder="t('projectPlaceholder')"
            /></label>
            <label class="full"
              >{{ t('summary') }}
              <textarea
                v-model="form.summary"
                required
                maxlength="240"
                rows="3"
                :placeholder="t('summaryPlaceholder')"
              />
            </label>
            <label
              >{{ t('owner') }}
              <input
                v-model="form.owner"
                required
                maxlength="120"
                :placeholder="t('ownerPlaceholder')"
            /></label>
            <label
              >{{ t('status') }}
              <select v-model="form.status">
                <option v-for="item in statuses" :key="item" :value="item">
                  {{ statusLabel(item) }}
                </option>
              </select></label
            >
            <label
              >{{ t('dueDate') }} <input v-model="form.dueDate" type="date" required
            /></label>
          </div>
          <p v-if="formError" class="failure" role="alert">{{ formError }}</p>
          <div class="actions modal-actions">
            <button type="button" class="secondary" @click="formOpen = false">
              {{ t('cancel') }}</button><button type="submit" class="primary">
              {{ t(editingId ? 'save' : 'create') }}
            </button>
          </div>
        </form>
      </section>
    </div>
    <div v-if="deleteTarget" class="modal-backdrop" @click.self="deleteTarget = null">
      <section
        class="modal card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
      >
        <h2 id="delete-title">
          {{ t('deleteQuestion', { name: deleteTarget.name }) }}
        </h2>
        <p class="muted">{{ t('deleteWarning') }}</p>
        <div class="actions modal-actions">
          <button class="secondary" @click="deleteTarget = null">
            {{ t('cancel') }}</button><button
            class="primary destructive"
            @click="removeProject"
          >
            {{ t('deleteProject') }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

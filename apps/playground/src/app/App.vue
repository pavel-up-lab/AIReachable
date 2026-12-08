<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ProjectDeskPage from '../pages/project-desk/ui/ProjectDeskPage.vue'
import { createPlaygroundOptions } from './providers/integration'
import { getModelConfig } from './config/model'
import { capabilities } from '../features/project-actions'
import type { AppLocale } from './i18n'

const { t, locale } = useI18n({ useScope: 'global' })
const language = computed({
  get: () => locale.value as AppLocale,
  set: (value: AppLocale) => {
    locale.value = value
  },
})
watch(
  locale,
  (value) => {
    document.documentElement.lang = value
  },
  { immediate: true },
)

const endpoint = ref('')
const model = ref('')
const protocol = ref<'standard' | 'compact'>('standard')
const modelOptions = ref<ReturnType<typeof createPlaygroundOptions> | null>(null)
const modelError = ref('')
const modelBusy = ref(false)
const activeEndpoint = ref('')
const activeModel = ref('')
const activeProtocol = ref<'standard' | 'compact'>('standard')
const modelConfigured = computed(() => modelOptions.value !== null)
const modelChanged = computed(
  () =>
    modelConfigured.value &&
    (endpoint.value.trim() !== activeEndpoint.value ||
      model.value.trim() !== activeModel.value ||
      protocol.value !== activeProtocol.value),
)

function connect(): void {
  if (modelBusy.value) return

  try {
    const config = {
      ...getModelConfig(endpoint.value, model.value),
      protocol: protocol.value,
    }
    modelOptions.value = createPlaygroundOptions(capabilities, config)
    activeEndpoint.value = config.baseUrl
    activeModel.value = config.model
    activeProtocol.value = protocol.value
    modelError.value = ''
  } catch {
    modelError.value = t('modelConfigError')
  }
}

function disconnect(): void {
  if (modelBusy.value) return

  modelOptions.value = null
  activeEndpoint.value = ''
  activeModel.value = ''
  activeProtocol.value = protocol.value
  modelError.value = ''
}
</script>

<template>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <span class="mark">◆</span>
        <span
          >Project desk <small>{{ t('brand') }}</small></span
        >
      </div>
      <div class="topbar-actions">
        <span class="environment">{{ t('environment') }}</span>
        <label class="sr-only" for="language">{{ t('language') }}</label>
        <select
          id="language"
          v-model="language"
          class="language-switch"
          :aria-label="t('language')"
        >
          <option value="en">EN</option>
          <option value="ru">RU</option>
        </select>
      </div>
    </header>
    <main>
      <form class="model-setup card" @submit.prevent="connect">
        <div class="model-setup-heading">
          <div>
            <h2>{{ t('modelSetupTitle') }}</h2>
            <p class="hint">{{ t('modelSetupHint') }}</p>
          </div>
          <span class="connection-state" :class="{ connected: modelConfigured }">
            {{ t(modelConfigured ? 'modelConnected' : 'modelDisconnected') }}
          </span>
        </div>
        <div class="model-setup-fields">
          <label for="model-endpoint">
            {{ t('modelEndpoint') }}
            <input
              id="model-endpoint"
              v-model="endpoint"
              type="url"
              required
              :disabled="modelBusy"
              autocomplete="off"
              spellcheck="false"
              :placeholder="t('modelEndpointPlaceholder')"
            />
          </label>
          <label for="model-name">
            {{ t('modelName') }}
            <input
              id="model-name"
              v-model="model"
              type="text"
              required
              :disabled="modelBusy"
              autocomplete="off"
              spellcheck="false"
              :placeholder="t('modelNamePlaceholder')"
            />
          </label>
          <label for="model-protocol">
            {{ t('modelProtocol') }}
            <select id="model-protocol" v-model="protocol" :disabled="modelBusy">
              <option value="standard">{{ t('protocolStandard') }}</option>
              <option value="compact">{{ t('protocolCompact') }}</option>
            </select>
          </label>
          <div class="actions model-setup-actions">
            <button
              type="submit"
              class="primary"
              :disabled="modelBusy || (modelConfigured && !modelChanged)"
            >
              {{ t(modelConfigured ? 'updateModel' : 'connectModel') }}
            </button>
            <button
              v-if="modelConfigured"
              type="button"
              class="secondary"
              :disabled="modelBusy"
              @click="disconnect"
            >
              {{ t('disconnectModel') }}
            </button>
          </div>
        </div>
        <p v-if="modelError" class="failure" role="alert">{{ modelError }}</p>
        <p v-if="modelChanged" class="hint">{{ t('modelUnsaved') }}</p>
        <p class="hint model-setup-warning">{{ t('modelSetupWarning') }}</p>
      </form>
      <ProjectDeskPage
        :runtime-options="modelOptions"
        @model-busy-change="modelBusy = $event"
      />
    </main>
  </div>
</template>

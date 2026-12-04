<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ProjectDeskPage from '../pages/project-desk/ui/ProjectDeskPage.vue'
import { createPlaygroundOptions } from './providers/integration'
import { capabilities } from '../features/project-actions'
import type { AppLocale } from './i18n'

const modelConfig = (() => {
  try {
    return { options: createPlaygroundOptions(capabilities), error: null }
  } catch (error) {
    return { options: null, error: error instanceof Error ? error.message : 'Invalid model configuration' }
  }
})()
const { t, locale } = useI18n({ useScope: 'global' })
const language = computed({
  get: () => locale.value as AppLocale,
  set: (value: AppLocale) => { locale.value = value },
})
watch(locale, (value) => { document.documentElement.lang = value }, { immediate: true })

const github = 'https://github.com/pavel-up-lab/AIReachable'
const npmCore = 'https://www.npmjs.com/package/@aireachable/core'
</script>

<template>
  <div class="landing">
    <header class="site-header">
      <a class="site-brand" href="#top" aria-label="AIReachable">
        <span class="site-mark">◈</span>
        <span>AI<span class="brand-accent">Reachable</span></span>
      </a>
      <nav class="site-nav" :aria-label="t('landing.navLabel')">
        <a href="#how">{{ t('landing.navHow') }}</a>
        <a href="#features">{{ t('landing.navFeatures') }}</a>
        <a href="#demo">{{ t('landing.navDemo') }}</a>
      </nav>
      <div class="site-header-actions">
        <label class="sr-only" for="language">{{ t('language') }}</label>
        <select id="language" v-model="language" class="language-switch" :aria-label="t('language')">
          <option value="en">EN</option><option value="ru">RU</option>
        </select>
        <a class="header-github" :href="github" target="_blank" rel="noopener noreferrer">{{ t('landing.github') }} <span aria-hidden="true">↗</span></a>
      </div>
    </header>

    <main id="top">
      <section class="hero landing-container" aria-labelledby="hero-title">
        <div class="hero-copy">
          <span class="landing-kicker"><span class="kicker-dot"></span>{{ t('landing.heroEyebrow') }}</span>
          <h1 id="hero-title">{{ t('landing.heroLine1') }} <em>{{ t('landing.heroLine2') }}</em></h1>
          <p class="hero-description">{{ t('landing.heroDescription') }}</p>
          <div class="hero-actions">
            <a class="landing-button landing-button-primary" href="#demo">{{ t('landing.tryDemo') }} <span aria-hidden="true">↗</span></a>
            <a class="landing-button landing-button-outline" :href="github" target="_blank" rel="noopener noreferrer">{{ t('landing.viewSource') }} <span aria-hidden="true">↗</span></a>
          </div>
          <div class="hero-note"><span class="note-icon">✓</span>{{ t('landing.heroNote') }}</div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <div class="art-orbit orbit-outer"></div>
          <div class="art-orbit orbit-inner"></div>
          <div class="art-glow"></div>
          <div class="art-card art-prompt"><span class="art-card-icon">✳</span><span>{{ t('landing.artPrompt') }}</span><span class="art-card-arrow">↗</span></div>
          <div class="art-connector connector-one"></div>
          <div class="art-card art-check"><span class="art-card-icon">✓</span><span>{{ t('landing.artCheck') }}</span></div>
          <div class="art-connector connector-two"></div>
          <div class="art-card art-action"><span class="art-card-icon">◆</span><span>{{ t('landing.artAction') }}</span><span class="art-action-dot"></span></div>
          <span class="art-annotation art-annotation-one">{{ t('landing.artAnnotationOne') }}</span>
          <span class="art-annotation art-annotation-two">{{ t('landing.artAnnotationTwo') }}</span>
        </div>
        <div class="hero-index">01 / 04 <span>↓</span></div>
      </section>

      <section class="proof-band" aria-label="Architecture">
        <div class="landing-container proof-inner">
          <span>{{ t('landing.proofLead') }}</span>
          <strong>{{ t('landing.proofOne') }}</strong><i></i>
          <strong>{{ t('landing.proofTwo') }}</strong><i></i>
          <strong>{{ t('landing.proofThree') }}</strong>
        </div>
      </section>

      <section id="how" class="section-block landing-container how-section">
        <div class="section-heading">
          <span class="landing-kicker">{{ t('landing.howEyebrow') }}</span>
          <h2>{{ t('landing.howTitle') }}</h2>
          <p>{{ t('landing.howDescription') }}</p>
        </div>
        <div class="how-grid">
          <article class="how-card">
            <div class="how-card-top"><span class="step-number">01</span><span class="how-icon">⌘</span></div>
            <h3>{{ t('landing.stepOneTitle') }}</h3>
            <p>{{ t('landing.stepOneDescription') }}</p>
            <code>defineCapability({ name, args, execute })</code>
          </article>
          <article class="how-card">
            <div class="how-card-top"><span class="step-number">02</span><span class="how-icon">✳</span></div>
            <h3>{{ t('landing.stepTwoTitle') }}</h3>
            <p>{{ t('landing.stepTwoDescription') }}</p>
            <code>planner.propose(request)</code>
          </article>
          <article class="how-card">
            <div class="how-card-top"><span class="step-number">03</span><span class="how-icon">◇</span></div>
            <h3>{{ t('landing.stepThreeTitle') }}</h3>
            <p>{{ t('landing.stepThreeDescription') }}</p>
            <code>runtime.confirm() / reject()</code>
          </article>
        </div>
      </section>

      <section id="features" class="feature-section">
        <div class="landing-container feature-layout">
          <div class="feature-intro">
            <span class="landing-kicker">{{ t('landing.featuresEyebrow') }}</span>
            <h2>{{ t('landing.featuresTitle') }}</h2>
            <p>{{ t('landing.featuresDescription') }}</p>
            <a :href="github" target="_blank" rel="noopener noreferrer" class="feature-link">{{ t('landing.exploreDocs') }} <span aria-hidden="true">↗</span></a>
          </div>
          <div class="feature-list">
            <div class="feature-item"><span class="feature-symbol">01 /</span><div><h3>{{ t('landing.featureOneTitle') }}</h3><p>{{ t('landing.featureOneDescription') }}</p></div><span class="feature-arrow">↗</span></div>
            <div class="feature-item"><span class="feature-symbol">02 /</span><div><h3>{{ t('landing.featureTwoTitle') }}</h3><p>{{ t('landing.featureTwoDescription') }}</p></div><span class="feature-arrow">↗</span></div>
            <div class="feature-item"><span class="feature-symbol">03 /</span><div><h3>{{ t('landing.featureThreeTitle') }}</h3><p>{{ t('landing.featureThreeDescription') }}</p></div><span class="feature-arrow">↗</span></div>
            <div class="feature-item"><span class="feature-symbol">04 /</span><div><h3>{{ t('landing.featureFourTitle') }}</h3><p>{{ t('landing.featureFourDescription') }}</p></div><span class="feature-arrow">↗</span></div>
          </div>
        </div>
      </section>

      <section id="demo" class="demo-section">
        <div class="landing-container">
          <div class="demo-heading">
            <div><span class="landing-kicker">{{ t('landing.demoEyebrow') }}</span><h2>{{ t('landing.demoTitle') }}</h2><p>{{ t('landing.demoDescription') }}</p></div>
            <div class="demo-heading-note"><span class="live-dot"></span>{{ t('landing.demoBadge') }}</div>
          </div>
          <div class="demo-frame">
            <ProjectDeskPage v-if="modelConfig.options" :runtime-options="modelConfig.options" />
            <div v-else class="demo-error" role="alert">{{ t('modelConfigError') }}: {{ modelConfig.error }}</div>
          </div>
          <p class="demo-disclaimer">{{ t('landing.demoDisclaimer') }}</p>
        </div>
      </section>

      <section class="closing-section">
        <div class="landing-container closing-inner">
          <span class="landing-kicker">{{ t('landing.closingEyebrow') }}</span>
          <h2>{{ t('landing.closingTitle') }}</h2>
          <p>{{ t('landing.closingDescription') }}</p>
          <div class="hero-actions">
            <a class="landing-button landing-button-light" :href="github" target="_blank" rel="noopener noreferrer">{{ t('landing.viewSource') }} <span aria-hidden="true">↗</span></a>
            <a class="landing-button landing-button-ghost" :href="npmCore" target="_blank" rel="noopener noreferrer">{{ t('landing.viewNpm') }} <span aria-hidden="true">↗</span></a>
          </div>
        </div>
        <span class="closing-decoration" aria-hidden="true">◈</span>
      </section>
    </main>
    <footer class="site-footer">
      <div class="landing-container footer-inner">
        <span class="footer-brand">◈ AIReachable</span>
        <span>{{ t('landing.footerNote') }}</span>
        <a :href="github" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      </div>
    </footer>
  </div>
</template>

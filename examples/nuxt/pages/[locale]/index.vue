<script setup lang="ts">
import { useTranslations } from '@yuzhuc/i18n/vue'
import { i18n } from '~/i18n'

const t = useTranslations(i18n, 'home')
</script>

<template>
  <main>
    <h1>{{ t('title') }}</h1>
    <p>{{ t('intro', { name: 'Ada' }) }}</p>
  </main>
</template>

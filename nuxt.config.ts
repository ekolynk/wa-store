// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxt/ui'],

  vite: {
    server: {
      // Local GoWA webhooks are sent to the local Nuxt server.
      allowedHosts: ['.trycloudflare.com'],
    },
  },

  css: ['~/assets/css/main.css'],

  routeRules: {
    '/': { redirect: '/admin' },
    '/admin': { ssr: false },
    '/admin/**': { ssr: false },
  },

  runtimeConfig: {
    // GoWA local REST service
    gowaBaseUrl: 'http://127.0.0.1:3001',
    gowaApiKey: '',
    gowaBasicAuth: '',
    gowaDeviceId: 'wa-store',
    gowaWebhookSecret: '',

    // Admin dashboard auth
    adminPassword: '',
    sessionPassword: '',
  },
})

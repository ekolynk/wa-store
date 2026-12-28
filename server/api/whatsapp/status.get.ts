export default defineEventHandler(async () => {
  const config = useRuntimeConfig()
  const baseUrl = String(config.gowaBaseUrl).replace(/\/+$/, '')
  const deviceId = String(config.gowaDeviceId)
  if (!baseUrl || !deviceId) {
    throw createError({ statusCode: 503, statusMessage: 'GoWA belum dikonfigurasi.' })
  }

  try {
    const result = await $fetch<any>(`${baseUrl}/devices/${encodeURIComponent(deviceId)}/status`, {
      headers: {
        'X-Device-Id': deviceId,
        ...(config.gowaApiKey ? { Authorization: `Bearer ${config.gowaApiKey}` } : config.gowaBasicAuth ? { Authorization: `Basic ${config.gowaBasicAuth}` } : {}),
      },
      timeout: 5000,
    })
    const state = result?.results ?? {}
    return {
      available: true,
      connected: !!state.is_connected,
      loggedIn: !!state.is_logged_in,
      jid: state.jid ?? null,
    }
  }
  catch {
    return { available: false, connected: false, loggedIn: false, jid: null }
  }
})

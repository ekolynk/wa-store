export default defineEventHandler(async (_event): Promise<{
  available: boolean
  connected: boolean
  loggedIn: boolean
  jid: string | null
}> => {
  const config = useRuntimeConfig()
  const baseUrl = String(config.gowaBaseUrl).replace(/\/+$/, '')
  const deviceId = String(config.gowaDeviceId)
  if (!baseUrl || !deviceId) {
    throw createError({ statusCode: 503, statusMessage: 'GoWA belum dikonfigurasi.' })
  }

  try {
    const request = $fetch as any
    const result: any = await request(`${baseUrl}/devices/${encodeURIComponent(deviceId)}/status`, {
      headers: {
        'X-Device-Id': deviceId,
        ...(config.gowaApiKey ? { Authorization: `Bearer ${config.gowaApiKey}` } : config.gowaBasicAuth ? { Authorization: `Basic ${config.gowaBasicAuth}` } : {}),
      },
      timeout: 5000,
    })
    const state: any = result?.results ?? {}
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

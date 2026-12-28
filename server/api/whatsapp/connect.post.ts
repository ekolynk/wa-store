import { Buffer } from 'node:buffer'

export default defineEventHandler(async () => {
  const config = useRuntimeConfig()
  const baseUrl = String(config.gowaBaseUrl).replace(/\/+$/, '')
  const deviceId = String(config.gowaDeviceId)
  const webhookSecret = String(config.gowaWebhookSecret)

  if (!baseUrl || !deviceId || !webhookSecret) {
    throw createError({ statusCode: 503, statusMessage: 'Konfigurasi GoWA belum lengkap.' })
  }

  const headers: Record<string, string> = {
    'X-Device-Id': deviceId,
    ...(config.gowaApiKey ? { Authorization: `Bearer ${config.gowaApiKey}` } : config.gowaBasicAuth ? { Authorization: `Basic ${config.gowaBasicAuth}` } : {}),
  }
  const request = <T>(path: string, method: 'GET' | 'POST' = 'GET', body?: Record<string, unknown>) =>
    $fetch<T>(`${baseUrl}${path}`, { method, headers, body, timeout: 20_000 })

  const statusPath = `/devices/${encodeURIComponent(deviceId)}/status`
  let status: any
  try {
    status = await request<any>(statusPath)
  }
  catch (error: any) {
    if (error?.response?.status !== 404 && error?.statusCode !== 404) throw error
    // Provision one dedicated local device slot and bind its webhook at creation.
    await request('/devices', 'POST', {
      device_id: deviceId,
      webhook_url: 'http://127.0.0.1:3000/api/whatsapp/webhook',
      webhook_secret: webhookSecret,
      webhook_events: 'message,device.connected,device.disconnected,device.qr',
    })
    status = await request<any>(statusPath)
  }

  const current = status?.results ?? {}
  if (current.is_logged_in || current.is_connected) {
    return { connected: !!current.is_connected, loggedIn: !!current.is_logged_in, jid: current.jid ?? null }
  }

  const login = await request<any>(`/devices/${encodeURIComponent(deviceId)}/login`)
  const qrLink = login?.results?.qr_link
  if (!qrLink) {
    return { connected: false, loggedIn: false, qr: null, message: login?.message ?? 'QR belum tersedia.' }
  }

  const qrUrl = new URL(qrLink, baseUrl)
  // Keep the QR image behind the local Nuxt endpoint; never expose GoWA credentials.
  const qrResponse = await fetch(qrUrl, { headers, signal: AbortSignal.timeout(15_000) })
  if (!qrResponse.ok) {
    throw createError({ statusCode: 502, statusMessage: 'Gagal mengambil QR dari GoWA.' })
  }
  const image = Buffer.from(await qrResponse.arrayBuffer())
  if (image.length > 1_000_000) {
    throw createError({ statusCode: 502, statusMessage: 'Ukuran QR GoWA tidak valid.' })
  }
  const contentType = qrResponse.headers.get('content-type')?.split(';')[0] || 'image/png'
  return {
    connected: false,
    loggedIn: false,
    qr: `data:${contentType};base64,${image.toString('base64')}`,
    expiresIn: login?.results?.qr_duration ?? 30,
  }
})

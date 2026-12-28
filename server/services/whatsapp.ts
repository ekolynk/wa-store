import { Buffer } from 'node:buffer'

const MAX_TEXT_LENGTH = 4096

export interface WhatsAppIncomingMessage {
  id: string
  from: string
  chat_id: string
  body?: string
  interactive_reply?: {
    kind?: string
    id?: string
    title?: string
    description?: string
    name?: string
    response_json?: string
  }
}

export type OutgoingInteractive =
  | { kind: 'buttons', text: string, buttons: { id: string, title: string }[], imageUrl?: string }
  | { kind: 'list', text: string, buttonLabel: string, items: { id: string, title: string, description?: string }[] }
  | { kind: 'carousel', text: string, cards: { imageUrl: string, text: string, buttons: { id: string, title: string }[] }[] }

export interface GowaWebhookPayload {
  event: string
  device_id?: string
  timestamp?: string
  payload?: WhatsAppIncomingMessage & {
    is_from_me?: boolean
    from_name?: string
    sender_display_name?: string
  }
}

function getGowaConfig() {
  const config = useRuntimeConfig()
  if (!config.gowaBaseUrl || !config.gowaDeviceId) {
    throw createError({ statusCode: 503, statusMessage: 'GoWA belum dikonfigurasi. Periksa pengaturan GoWA.' })
  }
  return {
    baseUrl: String(config.gowaBaseUrl).replace(/\/+$/, ''),
    apiKey: String(config.gowaApiKey),
    basicAuth: String(config.gowaBasicAuth),
    deviceId: String(config.gowaDeviceId),
  }
}

async function gowaRequest<T>(path: string, options: { method?: 'GET' | 'POST', body?: Record<string, unknown> } = {}): Promise<T> {
  const config = getGowaConfig()
  const request = $fetch as any
  return await request(`${config.baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : config.basicAuth ? { Authorization: `Basic ${config.basicAuth}` } : {}),
      'X-Device-Id': config.deviceId,
    },
    body: options.body,
    timeout: 20_000,
  }) as T
}

export async function sendTextMessage(to: string, text: string) {
  const message = text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH - 1)}…` : text
  try {
    await gowaRequest('/send/message', { method: 'POST', body: { phone: to, message } })
  }
  catch (error) {
    console.error('[gowa] text send failed:', error)
    throw error
  }
}

const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max - 1)}…` : value

function quickReply(button: { id: string, title: string }) {
  return {
    name: 'quick_reply',
    params: { display_text: clip(button.title, 20), id: clip(button.id, 200) },
  }
}

async function imageAsBase64(url: string): Promise<string | undefined> {
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol)) return
    const response = await fetch(parsed, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) return
    const type = response.headers.get('content-type')?.split(';')[0]?.trim()
    const bytes = Buffer.from(await response.arrayBuffer())
    if (!type || !['image/jpeg', 'image/png'].includes(type) || bytes.length > 2_000_000) return
    return bytes.toString('base64')
  }
  catch {
    return
  }
}

export async function sendInteractive(to: string, message: OutgoingInteractive) {
  if (message.kind === 'buttons') {
    const buttons = message.buttons.slice(0, 3).map(quickReply)
    if (!buttons.length) return sendTextMessage(to, message.text)
    await gowaRequest('/send/interactive', {
      method: 'POST',
      body: {
        phone: to,
        body: clip(message.text, 4096),
        buttons,
      },
    })
    return
  }

  if (message.kind === 'list') {
    const rows = message.items.slice(0, 10).map(item => ({
      id: clip(item.id, 200),
      title: clip(item.title, 24),
      ...(item.description ? { description: clip(item.description, 72) } : {}),
    }))
    if (!rows.length) return sendTextMessage(to, message.text)
    await gowaRequest('/send/interactive', {
      method: 'POST',
      body: {
        phone: to,
        body: clip(message.text, 4096),
        buttons: [{
          name: 'single_select',
          params: {
            title: clip(message.buttonLabel, 24),
            sections: [{ title: 'Pilihan', rows }],
          },
        }],
      },
    })
    return
  }

  // GoWA carousel cards require a minimum of two cards. Images are optional.
  const cards = await Promise.all(message.cards.slice(0, 10).map(async card => ({
    body: clip(card.text, 4096),
    ...(card.imageUrl ? { image_base64: await imageAsBase64(card.imageUrl) } : {}),
    buttons: card.buttons.slice(0, 3).map(quickReply),
  })))
  if (cards.length < 2) {
    const first = message.cards[0]
    if (first) {
      await sendTextMessage(to, `${message.text}\n\n${first.text}`)
      return
    }
    return sendTextMessage(to, message.text)
  }
  await gowaRequest('/send/interactive', {
    method: 'POST',
    body: { phone: to, body: clip(message.text, 4096), cards },
  })
}

/** GoWA exposes read receipts through its message API; keep this cosmetic and non-blocking. */
export async function markAsRead(_messageId: string) {
  // Deliberately a no-op in the first adapter version. The bot pipeline must not
  // depend on an optional receipt/typing endpoint.
}


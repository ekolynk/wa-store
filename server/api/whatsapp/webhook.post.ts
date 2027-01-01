import type { ModelMessage } from 'ai'
import type { GowaWebhookPayload, OutgoingInteractive } from '../../services/whatsapp'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { useDb } from '../../db'
import { customers, messages } from '../../db/schema'
import { generateReply } from '../../services/agent'
import { sendInteractive, sendTextMessage } from '../../services/whatsapp'

const HISTORY_LIMIT = 20
const MAX_WEBHOOK_AGE_SECONDS = 300

function verifyGowaWebhook(rawBody: string, signature: string | undefined, timestamp: string | undefined, secret: string) {
  if (!signature || !timestamp || !secret) return false
  const unixTime = Number(timestamp)
  if (!Number.isFinite(unixTime) || Math.abs(Date.now() / 1000 - unixTime) > MAX_WEBHOOK_AGE_SECONDS) return false
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest()
  const received = Buffer.from(signature.replace(/^sha256=/, ''), 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const rawBody = await readRawBody(event)
  const signature = getHeader(event, 'x-webhook-signature-256')
  const timestamp = getHeader(event, 'x-webhook-timestamp')

  if (!rawBody || !verifyGowaWebhook(rawBody, signature, timestamp, config.gowaWebhookSecret)) {
    console.warn('[gowa-webhook] rejected: invalid signature or stale timestamp')
    throw createError({ statusCode: 401, statusMessage: 'Invalid GoWA webhook signature' })
  }

  let data: GowaWebhookPayload
  try {
    data = JSON.parse(rawBody) as GowaWebhookPayload
  }
  catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid JSON payload' })
  }

  if (data.event !== 'message' || !data.payload || data.payload.is_from_me) {
    return { received: true, ignored: true }
  }

  const message = data.payload
  const destination = message.chat_id || message.from
  if (!message.id || !message.from || !destination) {
    return { received: true, ignored: true }
  }

  // The current store workflow is for one-to-one customer chats. Do not reply
  // to groups or status broadcasts until group-specific customer handling exists.
  if (destination.endsWith('@g.us') || destination === 'status@broadcast') {
    return { received: true, ignored: true }
  }

  await handleMessage(message, destination, message.sender_display_name || message.from_name)
    .catch((error) => console.error('[gowa-webhook] failed to process message', message.id, error))

  return { received: true }
})

function extractUserContent(message: GowaWebhookPayload['payload']): string | null {
  if (!message) return null
  const reply = message.interactive_reply
  if (reply?.title) return `[Selected: ${reply.title} (id: ${reply.id ?? 'unknown'})]`
  if (message.body?.trim()) return message.body.trim()
  return null
}

function describeInteractive(message: OutgoingInteractive) {
  if (message.kind === 'buttons') {
    return `${message.imageUrl ? '[Product photo]\n' : ''}${message.text}\n[Buttons: ${message.buttons.map(button => button.title).join(' | ')}]`
  }
  if (message.kind === 'carousel') {
    const names = message.cards.map(card => card.text.split('\n')[0]).join(' | ')
    return `${message.text}\n[Carousel of product cards: ${names}]`
  }
  return `${message.text}\n[Menu "${message.buttonLabel}": ${message.items.map(item => item.title).join(' | ')}]`
}

async function handleMessage(
  message: NonNullable<GowaWebhookPayload['payload']>,
  destination: string,
  contactName: string | undefined,
) {
  const userContent = extractUserContent(message)
  if (!userContent) {
    await sendTextMessage(destination, 'Maaf, saat ini saya baru bisa memproses pesan teks dan pilihan menu 🙏')
    return
  }

  // Keep the sender JID as the unique customer key. This supports both phone JIDs
  // and newer @lid identifiers without truncating them into ambiguous phone IDs.
  const customerKey = message.from.slice(0, 128)
  const db = useDb()
  const [customer] = await db.insert(customers)
    .values({ waId: customerKey, name: contactName })
    .onConflictDoUpdate({ target: customers.waId, set: { name: contactName } })
    .returning()

  const inserted = await db.insert(messages)
    .values({
      customerId: customer!.id,
      role: 'user',
      content: userContent,
      waMessageId: message.id,
    })
    .onConflictDoNothing({ target: messages.waMessageId })
    .returning({ id: messages.id })

  if (inserted.length === 0) {
    console.log('[gowa-webhook] duplicate delivery of %s, skipping', message.id)
    return
  }

  const history = await db.select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.customerId, customer!.id))
    .orderBy(asc(messages.createdAt), asc(messages.id))
    .then(rows => rows.slice(-HISTORY_LIMIT))

  const reply = await generateReply(
    customer!.id,
    history.map(row => ({ role: row.role, content: row.content }) satisfies ModelMessage),
  )

  const historyContent = [
    ...(reply.text ? [reply.text] : []),
    ...reply.interactive.map(describeInteractive),
  ].join('\n')

  await db.insert(messages).values({
    customerId: customer!.id,
    role: 'assistant',
    content: historyContent,
  })

  if (reply.text) await sendTextMessage(destination, reply.text)
  for (const interactive of reply.interactive) await sendInteractive(destination, interactive)
  console.log('[gowa-webhook] reply delivered to %s', destination)
}

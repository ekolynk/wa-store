/**
 * GoWA uses a signed POST webhook and does not use Meta's GET verification handshake.
 * Keep GET available as a simple local diagnostic endpoint.
 */
export default defineEventHandler(() => ({
  provider: 'GoWA',
  webhook: 'POST',
  status: 'ready',
}))

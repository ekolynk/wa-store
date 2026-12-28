<script setup lang="ts">
definePageMeta({ layout: 'admin', middleware: 'admin' })

const { data: stats, status } = useFetch('/api/admin/stats', { lazy: true })
const { data: whatsapp, refresh: refreshWhatsapp } = useFetch('/api/whatsapp/status')
const qr = ref<string | null>(null)
const connecting = ref(false)
const toast = useToast()

async function connectWhatsApp() {
  connecting.value = true
  qr.value = null
  try {
    const result = await $fetch<{ connected: boolean, loggedIn: boolean, qr?: string | null, message?: string }>('/api/whatsapp/connect', { method: 'POST' })
    qr.value = result.qr ?? null
    await refreshWhatsapp()
    if (result.loggedIn) toast.add({ title: 'WhatsApp sudah terhubung', color: 'success' })
  }
  catch (error: any) {
    toast.add({ title: 'Gagal menghubungkan GoWA', description: error?.data?.statusMessage || error?.message || 'Periksa service GoWA.', color: 'error' })
  }
  finally {
    connecting.value = false
  }
}
</script>

<template>
  <div>
    <h1 class="mb-6 text-2xl font-bold">
      Dashboard
    </h1>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <template v-if="status === 'pending'">
        <USkeleton v-for="i in 4" :key="i" class="h-24 rounded-lg" />
      </template>
      <template v-else-if="stats">
        <AdminStatCard icon="i-lucide-package" label="Active products" :value="stats.products" />
        <AdminStatCard icon="i-lucide-users" label="Customers" :value="stats.customers" />
        <AdminStatCard icon="i-lucide-receipt" label="Pending orders" :value="stats.pendingOrders" />
        <AdminStatCard icon="i-lucide-message-circle" label="Messages today" :value="stats.messagesToday" />
      </template>
    </div>

    <UCard class="mt-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="text-lg font-semibold">Koneksi WhatsApp</h2>
          <p class="mt-1 text-sm text-muted">
            WhatsApp berjalan melalui GoWA lokal di komputer ini.
          </p>
        </div>
        <UBadge :color="whatsapp?.loggedIn ? 'success' : whatsapp?.available ? 'warning' : 'error'">
          {{ whatsapp?.loggedIn ? 'Terhubung' : whatsapp?.available ? 'Belum dipasangkan' : 'GoWA tidak aktif' }}
        </UBadge>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-3">
        <p v-if="whatsapp?.jid" class="text-sm text-muted">
          {{ whatsapp.jid }}
        </p>
        <UButton :loading="connecting" icon="i-lucide-qr-code" @click="connectWhatsApp">
          {{ whatsapp?.loggedIn ? 'Periksa koneksi' : 'Hubungkan dengan QR' }}
        </UButton>
        <UButton color="neutral" variant="outline" icon="i-lucide-refresh-cw" @click="() => refreshWhatsapp()">
          Refresh status
        </UButton>
      </div>

      <div v-if="qr" class="mt-5 flex flex-col items-center gap-2 rounded-lg border border-default p-4">
        <img :src="qr" alt="QR pairing WhatsApp GoWA" class="h-64 w-64 bg-white p-2">
        <p class="text-sm text-muted">
          Buka WhatsApp di ponsel → Perangkat tertaut → Tautkan perangkat, lalu pindai QR ini.
        </p>
      </div>
    </UCard>
  </div>
</template>

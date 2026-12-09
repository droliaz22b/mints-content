import PocketBase, { ClientResponseError } from 'pocketbase'

// PocketBase client authenticated as the dedicated SERVICE ACCOUNT
// (auth collection `service_accounts`, no role). Database rules enforce:
//   recipes        → read only (writes require role admin|editor)
//   youtube_videos → read + create + update (no delete)
//   mcp_write_log  → create only
// So even a bug in this server cannot write to recipes.

const url = required('PB_URL')
const email = required('PB_SERVICE_EMAIL')
const password = required('PB_SERVICE_PASSWORD')

export const pb = new PocketBase(url)
pb.autoCancellation(false)

let loggingIn: Promise<void> | null = null

async function login(): Promise<void> {
  if (!loggingIn) {
    loggingIn = pb.collection('service_accounts').authWithPassword(email, password)
      .then(() => undefined)
      .finally(() => { loggingIn = null })
  }
  return loggingIn
}

// Run a PocketBase call as the service account; re-login once on 401.
export async function asService<T>(fn: () => Promise<T>): Promise<T> {
  if (!pb.authStore.isValid) await login()
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ClientResponseError && e.status === 401) {
      pb.authStore.clear()
      await login()
      return fn()
    }
    throw e
  }
}

export async function checkConnection(): Promise<void> {
  await login()
  const rec = pb.authStore.record
  if (rec?.collectionName !== 'service_accounts') throw new Error('Not authenticated as a service account')
}

function required(name: string): string {
  const v = process.env[name]
  if (!v) { console.error(`Missing env var ${name}`); process.exit(1) }
  return v
}

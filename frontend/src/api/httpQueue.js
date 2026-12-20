const MAX_CONCURRENT_GET_REQUESTS = 2
const MAX_TRANSIENT_GET_RETRIES = 3
const TRANSIENT_RETRY_STATUSES = new Set([429, 502, 503, 504])

let activeGetCount = 0
const pendingGetQueue = []

function acquireGetSlot() {
  if (activeGetCount < MAX_CONCURRENT_GET_REQUESTS) {
    activeGetCount += 1
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    pendingGetQueue.push(resolve)
  })
}

function releaseGetSlot() {
  const next = pendingGetQueue.shift()
  if (next) {
    next()
  } else {
    activeGetCount = Math.max(0, activeGetCount - 1)
  }
}

function computeRetryDelayMs(attempt, retryAfterHeader = '') {
  const parsedSec = Number(retryAfterHeader)
  if (Number.isFinite(parsedSec) && parsedSec > 0) {
    return Math.min(parsedSec * 1000, 3000)
  }
  const base = 300 * 2 ** attempt
  return base + Math.floor(Math.random() * 150)
}

export async function runWithGetQueueAndRetry(
  method,
  attemptFn,
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  const isGet = String(method || 'GET').toUpperCase() === 'GET'
  if (!isGet) {
    return attemptFn()
  }

  await acquireGetSlot()
  try {
    let attempt = 0
    while (true) {
      try {
        const outcome = await attemptFn()
        if (
          !outcome.ok &&
          TRANSIENT_RETRY_STATUSES.has(outcome.status) &&
          attempt < MAX_TRANSIENT_GET_RETRIES
        ) {
          const delayMs = computeRetryDelayMs(attempt, outcome.retryAfter)
          attempt += 1
          await sleepFn(delayMs)
          continue
        }
        return outcome
      } catch (err) {
        if (
          err?.code === 'NETWORK_OR_CORS_ERROR' &&
          attempt < MAX_TRANSIENT_GET_RETRIES
        ) {
          const delayMs = computeRetryDelayMs(attempt)
          attempt += 1
          await sleepFn(delayMs)
          continue
        }
        throw err
      }
    }
  } finally {
    releaseGetSlot()
  }
}

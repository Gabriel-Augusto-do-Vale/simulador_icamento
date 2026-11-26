// Cliente HTTP: token de acesso fica só em memória (não em localStorage) e é renovado
// automaticamente pelo refresh token, que está num cookie httpOnly inacessível ao JavaScript.
let accessToken: string | null = null
let refreshing: Promise<boolean> | null = null
let onSessionLost: (() => void) | null = null

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export function setAccessToken(t: string | null) { accessToken = t }
export function setSessionLostHandler(fn: () => void) { onSessionLost = fn }

async function doRefresh(): Promise<boolean> {
  const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
  if (!r.ok) { accessToken = null; return false }
  const data = await r.json()
  accessToken = data.access_token
  return true
}

export function refreshSession(): Promise<boolean> {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null })
  return refreshing
}

async function parseError(r: Response): Promise<ApiError> {
  let msg = `Erro ${r.status}`
  try {
    const body = await r.json()
    if (typeof body.detail === 'string') msg = body.detail
    else if (Array.isArray(body.detail)) msg = 'Dados inválidos: ' + body.detail.map((d: { loc: string[]; msg: string }) => `${d.loc.slice(1).join('.')} (${d.msg})`).join('; ')
  } catch { /* corpo não-JSON */ }
  return new ApiError(r.status, msg)
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal; raw?: boolean } = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = {}
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`
  const r = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal, credentials: 'same-origin',
  })
  if (r.status === 401 && retry && !path.startsWith('/api/auth/')) {
    if (await refreshSession()) return api<T>(path, opts, false)
    onSessionLost?.()
  }
  if (!r.ok) throw await parseError(r)
  if (opts.raw) return (await r.blob()) as T
  if (r.status === 204) return undefined as T
  return r.json() as Promise<T>
}

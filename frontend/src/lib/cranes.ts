import { useEffect, useState } from 'react'
import { api } from './api'
import type { CraneModel, CraneSummary } from '../types'

let listCache: Promise<CraneSummary[]> | null = null
const modelCache = new Map<string, Promise<CraneModel>>()

export function fetchCranes() {
  if (!listCache) listCache = api<CraneSummary[]>('/api/cranes').catch(e => { listCache = null; throw e })
  return listCache
}
export function fetchCrane(id: string) {
  if (!modelCache.has(id)) modelCache.set(id, api<CraneModel>(`/api/cranes/${id}`).catch(e => { modelCache.delete(id); throw e }))
  return modelCache.get(id)!
}
export function useCranes() {
  const [cranes, setCranes] = useState<CraneSummary[]>([])
  useEffect(() => { fetchCranes().then(setCranes).catch(() => {}) }, [])
  return cranes
}

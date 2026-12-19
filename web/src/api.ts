export const API = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8787'

export type Member = { id: string; nickname: string; role: 'host' | 'player' }
export type StoryRef = { id: string; status: string; title: string | null }
export type Result = { id: string; nickname: string; choice: string | null; points: number }
export type Reaction = { id: string; memberId: string; at: number; emoji: string }
export type Recap = {
  durationMs?: number
  historians?: string[]
  surprises?: string[]
  loved?: string[]
  rounds?: { title: string; guesses: number; correct: number; reactions: number }[]
  stories: string[]; guesses: number; scores: { id: string; nickname: string; points: number }[] }
export type State = {
  phase: 'LOBBY' | 'PLAYING' | 'VOTING' | 'CLOSING' | 'REVEAL' | 'RECAP'
  reactions?: Reaction[]; answeredCount?: number
  revision: number; serverNow: number; roomId: string
  me: Member; members: Member[]; stories?: StoryRef[]
  roundId?: string; playAt?: number; voteAt?: number; closeAt?: number
  isNarrator?: boolean; title?: string; hasVoted?: boolean; myChoice?: string
  caption?: string; previewUrl?: string; endingUrl?: string
  question?: string; choices?: Record<string, string>
  correctId?: string; answerText?: string; results?: Result[]; recap?: Recap
}
export type Draft = { title?: string; first?: number; last?: number; evidence?: string; question: string; choices: Record<string, string>; correctId: string; cutMs: number | null; caption: string | null }
export type Story = {
  id: string; status: 'UPLOADING' | 'PROCESSING' | 'REVIEW' | 'READY'; version: number; language: string
  durationMs: number; draft: Draft | null; title: string | null; manual: boolean; canSkipAi: boolean
  aiError?: string; words?: [string, number, number][]; sourceUrl?: string
  approved?: { question: string; choices: Record<string, string>; correctId: string; splitMs: number; caption: string; title: string }
}

export class ApiFailure extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code }
}

const key = (room: string) => `kahaani:${room}`
// sessionStorage (not localStorage): each tab is its own player, and a reload keeps the session.
export const saveSession = (room: string, token: string, invite?: string) =>
  sessionStorage.setItem(key(room), JSON.stringify({ token, invite }))
export const loadSession = (room: string): { token: string; invite?: string } | null => {
  try { return JSON.parse(sessionStorage.getItem(key(room)) ?? 'null') } catch { return null }
}

export async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiFailure(res.status, data.error ?? 'error', data.message ?? `Request failed (${res.status})`)
  return data as T
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export type Language = 'ta-IN' | 'hi-IN' | 'en-IN'
export type Origin = 'voice' | 'document' | 'typed'
export type Facts = Record<string, string | number | boolean | null>

export type Requirement = {
  id: string
  summary: string
  source_url: string
  section: string
  label: 'applicable' | 'conditional' | 'not_applicable' | 'unresolved'
  explanation: string
  source_status: string
}

export type Evaluation = {
  path: string
  requirements: Requirement[]
  due_date: string | null
  interest_start_date: string | null
  interest_estimate: string | null
  missing: string[]
  escalations: string[]
  draft_status: string
  effective_note: string
  submission_status: string
}

export type CaseRecord = {
  id: string
  language: Language
  created_at: string
  facts: Facts
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, options)
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(detail || `Request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

export const api = {
  createCase: (language: Language) => request<CaseRecord>('/api/cases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language }) }),
  getCase: (id: string) => request<CaseRecord>(`/api/cases/${id}`),
  updateLanguage: (id: string, language: Language) => request<CaseRecord>(`/api/cases/${id}/language`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language }) }),
  evaluate: (id: string) => request<Evaluation>(`/api/cases/${id}/evaluate`),
  decisionPack: (id: string) => request<any>(`/api/cases/${id}/decision-pack`),
  mockClaim: (id: string) => request<any>(`/api/cases/${id}/mock-claim`),
  escalationNote: (id: string) => request<any>(`/api/cases/${id}/escalation-note`),
  audit: (id: string) => request<{ events: any[] }>(`/api/cases/${id}/audit`),
  nextQuestion: (id: string) => request<{ next_question: { field: string; question: string } | null }>(`/api/cases/${id}/next-question`),
  searchSources: (query: string) => request<{ results: any[] }>(`/api/sources/search?q=${encodeURIComponent(query)}`),
  evaluation: () => request<any>('/api/evaluation'),
  utterance: (id: string, text: string, language: Language, origin: Origin) => request<any>(`/api/cases/${id}/utterance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, language, origin }) }),
  updateFacts: (id: string, updates: Facts, origin: Origin) => request<any>(`/api/cases/${id}/facts`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ updates, origin }) }),
  confirmFacts: (id: string, updates: Facts, origin: Origin) => request<any>(`/api/cases/${id}/facts/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ updates, origin }) }),
  upload: (id: string, file: File, language: Language) => {
    const form = new FormData()
    form.append('file', file)
    form.append('language', language)
    return request<any>(`/api/cases/${id}/documents`, { method: 'POST', body: form })
  },
}

export function downloadFile(name: string, content: string, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

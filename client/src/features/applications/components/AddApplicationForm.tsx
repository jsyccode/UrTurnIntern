import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Application, ApplicationStatus, Platform } from '../types'

const PLATFORMS: Platform[] = ['LinkedIn', 'JobStreet', 'MyCareersFuture', 'Company Portal', 'Indeed', 'Other']
const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected']

function toDateInputValue(value?: string) {
  return value?.slice(0, 10) ?? ''
}

interface Props {
  onSubmit?: (data: Omit<Application, 'id' | 'createdAt'>) => void | Promise<void>
  onCancel?: () => void
  prefill?: Partial<Application>
  title?: string
  submitLabel?: string
}

export function AddApplicationForm({
  onSubmit,
  onCancel,
  prefill,
  title = 'Add application',
  submitLabel = 'Save application',
}: Props) {
  const [company, setCompany]   = useState(prefill?.company ?? '')
  const [role, setRole]         = useState(prefill?.role ?? '')
  const [platform, setPlatform] = useState<Platform>(prefill?.platform ?? 'LinkedIn')
  const [status, setStatus]     = useState<ApplicationStatus>(prefill?.status ?? 'wishlist')
  const [deadline, setDeadline] = useState(toDateInputValue(prefill?.deadline))
  const [url, setUrl]           = useState(prefill?.url ?? '')
  const [notes, setNotes]       = useState(prefill?.notes ?? '')
  const [error, setError]       = useState('')

  async function handleSubmit() {
    if (!company.trim() || !role.trim()) {
      setError('Company and role are required.')
      return
    }
    setError('')
    await onSubmit?.({
      company: company.trim(),
      role: role.trim(),
      platform,
      status,
      deadline,
      url: url.trim(),
      notes: notes.trim(),
    })
  }

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 max-w-lg w-full">
      <h2 className="text-base font-semibold mb-4">{title}</h2>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Company *</label>
          <input
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
            value={company}
            onChange={e => setCompany(e.target.value)}
            placeholder="e.g. Grab"
          />
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Role *</label>
          <input
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
            value={role}
            onChange={e => setRole(e.target.value)}
            placeholder="e.g. SWE Intern"
          />
        </div>
      </div>

      <div className="mb-3">
        <label className="text-xs text-gray-500 mb-1 block">Platform</label>
        <select
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
          value={platform}
          onChange={e => setPlatform(e.target.value as Platform)}
        >
          {PLATFORMS.map(p => <option key={p}>{p}</option>)}
        </select>
      </div>

      <div className="mb-3">
        <label className="text-xs text-gray-500 mb-1 block">Status</label>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(s => (
            <button
              type="button"
              key={s}
              onClick={() => setStatus(s)}
              className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                status === s
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-medium'
                  : 'border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Deadline</label>
          <input
            type="date"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
            value={deadline}
            onChange={e => setDeadline(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Listing URL</label>
          <input
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://..."
          />
        </div>
      </div>

      <div className="mb-4">
        <label className="text-xs text-gray-500 mb-1 block">Notes</label>
        <textarea
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 resize-none"
          rows={3}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Job description or anything worth noting..."
        />
      </div>

      {error && <p className="text-xs text-red-600 mb-3">{error}</p>}

      <div className="flex justify-between">
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
        <Button onClick={handleSubmit}>{submitLabel}</Button>
      </div>
    </div>
  )
}

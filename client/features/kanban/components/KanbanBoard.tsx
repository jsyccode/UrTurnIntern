'use client'
import { useState } from 'react'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import { KanbanColumn } from './KanbanColumn'
import { AddApplicationForm } from '@/features/applications/components/AddApplicationForm'

const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected']

const SEED_APPS: Application[] = [
  { id: '1', company: 'Grab',      role: 'SWE Intern',           platform: 'LinkedIn',          status: 'interview', deadline: '2026-05-28', createdAt: '' },
  { id: '2', company: 'Shopee',    role: 'Backend Intern',       platform: 'LinkedIn',          status: 'interview', deadline: '2026-06-02', createdAt: '' },
  { id: '3', company: 'GovTech',   role: 'Fullstack Intern',     platform: 'MyCareersFuture',   status: 'interview', deadline: '2026-05-26', createdAt: '' },
  { id: '4', company: 'Sea Group', role: 'Data Intern',          platform: 'Company Portal',    status: 'oa',        deadline: '2026-05-22', createdAt: '' },
  { id: '5', company: 'Singtel',   role: 'Data Science Intern',  platform: 'MyCareersFuture',   status: 'oa',        deadline: '2026-05-25', createdAt: '' },
  { id: '6', company: 'ByteDance', role: 'Frontend Intern',      platform: 'LinkedIn',          status: 'applied',   deadline: '2026-06-10', createdAt: '' },
  { id: '7', company: 'Meta',      role: 'SWE Intern',           platform: 'LinkedIn',          status: 'applied',   deadline: '2026-06-15', createdAt: '' },
  { id: '8', company: 'Lazada',    role: 'Product Intern',       platform: 'JobStreet',         status: 'applied',   deadline: '2026-06-05', createdAt: '' },
  { id: '9', company: 'Stripe',    role: 'Engineering Intern',   platform: 'Company Portal',    status: 'offer',     deadline: '2026-05-23', createdAt: '' },
  { id: '10',company: 'Palantir',  role: 'Forward Deployed',     platform: 'Company Portal',    status: 'offer',     deadline: '2026-05-30', createdAt: '' },
  { id: '11',company: 'Google',    role: 'STEP Intern',          platform: 'Company Portal',    status: 'rejected',  createdAt: '' },
  { id: '12',company: 'DBS Bank',  role: 'Tech Intern',          platform: 'JobStreet',         status: 'wishlist',  createdAt: '' },
  { id: '13',company: 'Razer',     role: 'Software Intern',      platform: 'JobStreet',         status: 'wishlist',  createdAt: '' },
  { id: '14',company: 'Alibaba',   role: 'Cloud Intern',         platform: 'Indeed',            status: 'wishlist',  createdAt: '' },
]

export function KanbanBoard() {
  const [apps, setApps] = useState<Application[]>(SEED_APPS)
  const [showForm, setShowForm] = useState(false)

  function handleAdd(data: Omit<Application, 'id' | 'createdAt'>) {
    const newApp: Application = {
      ...data,
      id: String(Date.now()),
      createdAt: new Date().toISOString(),
    }
    setApps(prev => [newApp, ...prev])
    setShowForm(false)
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Topbar */}
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="text-sm font-semibold">InternshipTracker</span>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
        >
          + Add application
        </button>
      </div>

      {/* Add form overlay */}
      {showForm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
          <AddApplicationForm
            onSubmit={handleAdd}
            onCancel={() => setShowForm(false)}
          />
        </div>
      )}

      {/* Board */}
      <div className="p-4 overflow-x-auto">
        <div className="flex gap-3 min-w-max">
          {STATUSES.map(status => (
            <KanbanColumn
              key={status}
              status={status}
              applications={apps.filter(a => a.status === status)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { getContactsByRole, createContact, updateContact } from '@/app/actions/contacts'
import { Plus, Mail, Phone, Pencil } from 'lucide-react'

interface ContactSelectorProps {
  label: string
  roleType: string
  value?: string | null
  onChange: (id: string | null) => void
  error?: string
}

export function ContactSelector({ label, roleType, value, onChange, error }: ContactSelectorProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [contacts, setContacts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [newContactName, setNewContactName] = useState('')
  const [newContactEmail, setNewContactEmail] = useState('')
  const [newContactPhone, setNewContactPhone] = useState('')
  const [isCreatingSubmit, setIsCreatingSubmit] = useState(false)

  // Inline edit state for selected contact
  const [isEditingSelected, setIsEditingSelected] = useState(false)
  const [editEmail, setEditEmail] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [isUpdatingSelected, setIsUpdatingSelected] = useState(false)

  useEffect(() => {
    const loadContacts = async () => {
      setLoading(true)
      const res = await getContactsByRole(roleType)
      if (res.data) {
        setContacts(res.data)
      }
      setLoading(false)
    }
    loadContacts()
  }, [roleType])

  const selectedContact = contacts.find((c) => c.id === value)

  const handleCreate = async () => {
    if (!newContactName.trim()) return
    setIsCreatingSubmit(true)
    
    // Simple split for first and last name
    const parts = newContactName.trim().split(' ')
    const firstName = parts[0]
    const lastName = parts.length > 1 ? parts.slice(1).join(' ') : ''

    const res = await createContact({
      first_name: firstName,
      last_name: lastName,
      role_type: roleType,
      email: newContactEmail.trim() || undefined,
      phone: newContactPhone.trim() || undefined,
    })

    if (res.data) {
      setContacts(prev => [...prev, res.data])
      onChange(res.data.id)
      setIsCreating(false)
      setNewContactName('')
      setNewContactEmail('')
      setNewContactPhone('')
    }
    setIsCreatingSubmit(false)
  }

  const handleStartEditSelected = () => {
    if (!selectedContact) return
    setEditEmail(selectedContact.email || '')
    setEditPhone(selectedContact.phone || '')
    setIsEditingSelected(true)
  }

  const handleSaveSelected = async () => {
    if (!selectedContact) return
    setIsUpdatingSelected(true)
    const res = await updateContact(selectedContact.id, {
      first_name: selectedContact.first_name,
      last_name: selectedContact.last_name || '',
      role_type: selectedContact.role_type || roleType,
      email: editEmail.trim() || undefined,
      phone: editPhone.trim() || undefined,
    })
    if (res.data) {
      setContacts(prev => prev.map(c => c.id === selectedContact.id ? res.data : c))
      setIsEditingSelected(false)
    }
    setIsUpdatingSelected(false)
  }

  return (
    <div className="w-full min-w-0">
      <label className="block text-sm font-medium text-brand-black mb-1">{label}</label>
      
      {!isCreating ? (
        <div className="space-y-1.5 min-w-0">
          <div className="flex gap-2 min-w-0">
            <select
              className="flex-1 min-w-0 w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px] truncate"
              value={value || ''}
              onChange={(e) => {
                setIsEditingSelected(false)
                onChange(e.target.value || null)
              }}
              disabled={loading}
            >
              <option value="">{loading ? 'Loading...' : 'Select a contact...'}</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.first_name} {c.last_name}{c.email ? ` (${c.email})` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="shrink-0 px-3 py-2 border border-gray-300 rounded-md bg-gray-50 hover:bg-gray-100 flex items-center justify-center min-h-[44px]"
              title="Create new contact"
            >
              <Plus className="w-5 h-5 text-gray-600" />
            </button>
          </div>

          {selectedContact && !isEditingSelected && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 bg-gray-50 px-3 py-1.5 rounded border border-gray-200">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-gray-400" />
                  {selectedContact.email || <em className="text-gray-400">No email</em>}
                </span>
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-gray-400" />
                  {selectedContact.phone || <em className="text-gray-400">No phone</em>}
                </span>
              </div>
              <button
                type="button"
                onClick={handleStartEditSelected}
                className="inline-flex items-center gap-1 text-brand-gold hover:underline font-medium"
              >
                <Pencil className="w-3 h-3" />
                Edit Email/Phone
              </button>
            </div>
          )}

          {selectedContact && isEditingSelected && (
            <div className="p-3 bg-gray-50 border border-gray-200 rounded-md space-y-2">
              <p className="text-xs font-semibold text-gray-700">
                Update info for {selectedContact.first_name} {selectedContact.last_name}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  placeholder="Email address"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-md border border-gray-300 p-2 text-xs focus:ring-brand-gold focus:border-brand-gold"
                />
                <input
                  type="tel"
                  placeholder="Phone number"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full rounded-md border border-gray-300 p-2 text-xs focus:ring-brand-gold focus:border-brand-gold"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingSelected(false)}
                  className="px-2.5 py-1 text-xs text-gray-600 hover:text-gray-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSelected}
                  disabled={isUpdatingSelected}
                  className="px-3 py-1 bg-brand-gold text-brand-black text-xs font-medium rounded hover:bg-gold-hover disabled:opacity-50"
                >
                  {isUpdatingSelected ? 'Saving...' : 'Save Info'}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-3 bg-gray-50 border border-gray-200 rounded-md space-y-2.5">
          <input
            type="text"
            placeholder="Full Name * (e.g. John Doe)"
            value={newContactName}
            onChange={(e) => setNewContactName(e.target.value)}
            className="w-full rounded-md border border-gray-300 p-2 text-sm focus:ring-brand-gold focus:border-brand-gold min-h-[40px] bg-white"
            autoFocus
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="email"
              placeholder="Email (e.g. john@company.com)"
              value={newContactEmail}
              onChange={(e) => setNewContactEmail(e.target.value)}
              className="w-full rounded-md border border-gray-300 p-2 text-sm focus:ring-brand-gold focus:border-brand-gold min-h-[40px] bg-white"
            />
            <input
              type="tel"
              placeholder="Phone (e.g. 555-123-4567)"
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              className="w-full rounded-md border border-gray-300 p-2 text-sm focus:ring-brand-gold focus:border-brand-gold min-h-[40px] bg-white"
            />
          </div>
          <div className="flex justify-end space-x-2">
            <button
              type="button"
              onClick={() => {
                setIsCreating(false)
                setNewContactName('')
                setNewContactEmail('')
                setNewContactPhone('')
              }}
              className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900 border border-transparent min-h-[38px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={isCreatingSubmit || !newContactName.trim()}
              className="px-4 py-1.5 bg-brand-gold text-brand-black text-sm font-medium rounded-md hover:bg-gold-hover disabled:opacity-50 min-h-[38px]"
            >
              {isCreatingSubmit ? 'Saving...' : 'Save Contact'}
            </button>
          </div>
        </div>
      )}
      
      {error && <span className="text-danger text-xs mt-1 block">{error}</span>}
    </div>
  )
}

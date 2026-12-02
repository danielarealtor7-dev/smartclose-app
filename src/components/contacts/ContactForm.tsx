'use client'

import { useState } from 'react'
import { createContact, updateContact } from '@/app/actions/contacts'
import { X, Mail, Phone, User, Briefcase, Loader2 } from 'lucide-react'

export interface ContactData {
  id?: string
  first_name: string
  last_name?: string | null
  role_type?: string | null
  email?: string | null
  phone?: string | null
}

interface ContactFormProps {
  onClose: () => void
  initialData?: ContactData | null
  onSaved?: () => void
}

function normalizeDefaultRole(role?: string | null): string {
  if (!role) return 'REALTOR'
  const r = role.toUpperCase()
  if (r.includes('REALTOR') || r.includes('AGENT')) return 'REALTOR'
  if (r.includes('LENDER') || r.includes('LOAN')) return 'LENDER'
  if (r.includes('TITLE')) return 'TITLE'
  if (r.includes('ESCROW')) return 'ESCROW'
  if (r.includes('INSPECT')) return 'INSPECTOR'
  if (r.includes('CLIENT')) return 'CLIENT'
  return 'OTHER'
}

export function ContactForm({ onClose, initialData, onSaved }: ContactFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isEditing = Boolean(initialData?.id)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)

    const formData = new FormData(e.currentTarget)
    const data = {
      first_name: (formData.get('first_name') as string).trim(),
      last_name: (formData.get('last_name') as string).trim(),
      role_type: formData.get('role_type') as string,
      email: (formData.get('email') as string).trim() || undefined,
      phone: (formData.get('phone') as string).trim() || undefined,
    }

    const res = isEditing && initialData?.id
      ? await updateContact(initialData.id, data)
      : await createContact(data)

    if (res.error) {
      setError(res.error)
      setIsSubmitting(false)
    } else {
      if (onSaved) onSaved()
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-full border border-gray-100">
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/70">
          <div>
            <h2 className="text-lg font-bold text-brand-black">
              {isEditing ? 'Editar Contacto' : 'Nuevo Contacto'}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Completa nombre, rol, correo y teléfono para usarlo en tus expedientes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
                Nombre *
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  required
                  type="text"
                  name="first_name"
                  placeholder="Nombre"
                  defaultValue={initialData?.first_name || ''}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
                Apellido *
              </label>
              <input
                required
                type="text"
                name="last_name"
                placeholder="Apellido"
                defaultValue={initialData?.last_name || ''}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
              Rol / Especialidad *
            </label>
            <div className="relative">
              <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <select
                required
                name="role_type"
                defaultValue={normalizeDefaultRole(initialData?.role_type)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-gold focus:border-brand-gold bg-white"
              >
                <option value="REALTOR">Realtor / Agente</option>
                <option value="LENDER">Lender / Loan Officer</option>
                <option value="TITLE">Title Company</option>
                <option value="ESCROW">Escrow Agent / Officer</option>
                <option value="INSPECTOR">Property Inspector</option>
                <option value="CLIENT">Cliente (Buyer / Seller)</option>
                <option value="OTHER">Otro</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
              Correo Electrónico
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="email"
                name="email"
                placeholder="correo@empresa.com"
                defaultValue={initialData?.email || ''}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
              Teléfono
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="tel"
                name="phone"
                placeholder="+1 (555) 000-0000"
                defaultValue={initialData?.phone || ''}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
              />
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-2.5 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm bg-brand-gold text-brand-black hover:bg-gold-hover rounded-lg font-semibold transition-colors disabled:opacity-50 shadow-2xs"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSubmitting ? 'Guardando...' : isEditing ? 'Actualizar Contacto' : 'Guardar Contacto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

'use client'

import { useState, useMemo } from 'react'
import { EmptyState } from '@/components/ui/EmptyState'
import {
  Users,
  Mail,
  Phone,
  Plus,
  Pencil,
  Trash2,
  Search,
  MessageCircle,
  LayoutGrid,
  List,
  Copy,
  Check,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { ContactForm, ContactData } from '@/components/contacts/ContactForm'
import { deleteContact } from '@/app/actions/contacts'
import { useRouter } from 'next/navigation'

interface ContactItem {
  id: string
  first_name: string
  last_name?: string | null
  role_type?: string | null
  email?: string | null
  phone?: string | null
}

type RoleBucket = 'ALL' | 'REALTOR' | 'LENDER' | 'TITLE' | 'ESCROW' | 'INSPECTOR' | 'CLIENT' | 'INCOMPLETE'

function normalizeRoleBucket(role?: string | null): Exclude<RoleBucket, 'ALL' | 'INCOMPLETE'> {
  const r = (role || '').toUpperCase()
  if (r.includes('REALTOR') || r.includes('AGENT')) return 'REALTOR'
  if (r.includes('LENDER') || r.includes('LOAN')) return 'LENDER'
  if (r.includes('TITLE')) return 'TITLE'
  if (r.includes('ESCROW')) return 'ESCROW'
  if (r.includes('INSPECT')) return 'INSPECTOR'
  return 'CLIENT'
}

function getRoleMeta(role?: string | null): { label: string; badgeClass: string; avatarClass: string } {
  const bucket = normalizeRoleBucket(role)
  switch (bucket) {
    case 'REALTOR':
      return {
        label: role || 'Realtor',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200/70',
        avatarClass: 'bg-blue-50 text-blue-700 border-blue-200',
      }
    case 'LENDER':
      return {
        label: role || 'Lender',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
        avatarClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      }
    case 'TITLE':
      return {
        label: role || 'Title Company',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/70',
        avatarClass: 'bg-amber-50 text-amber-800 border-amber-200',
      }
    case 'ESCROW':
      return {
        label: role || 'Escrow Agent',
        badgeClass: 'bg-purple-50 text-purple-700 border-purple-200/70',
        avatarClass: 'bg-purple-50 text-purple-700 border-purple-200',
      }
    case 'INSPECTOR':
      return {
        label: role || 'Inspector',
        badgeClass: 'bg-teal-50 text-teal-700 border-teal-200/70',
        avatarClass: 'bg-teal-50 text-teal-700 border-teal-200',
      }
    default:
      return {
        label: role || 'Client',
        badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
        avatarClass: 'bg-gray-100 text-gray-700 border-gray-200',
      }
  }
}

export function ContactsClient({ initialContacts }: { initialContacts: ContactItem[] }) {
  const router = useRouter()
  const [showForm, setShowForm] = useState(false)
  const [editingContact, setEditingContact] = useState<ContactData | null>(null)
  const [contactToDelete, setContactToDelete] = useState<ContactItem | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleBucket>('ALL')
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const contacts = useMemo(() => initialContacts || [], [initialContacts])

  const stats = useMemo(() => {
    const counts: Record<RoleBucket, number> = {
      ALL: contacts.length,
      REALTOR: 0,
      LENDER: 0,
      TITLE: 0,
      ESCROW: 0,
      INSPECTOR: 0,
      CLIENT: 0,
      INCOMPLETE: 0,
    }
    contacts.forEach((c) => {
      counts[normalizeRoleBucket(c.role_type)]++
      if (!c.email || !c.phone) {
        counts.INCOMPLETE++
      }
    })
    return counts
  }, [contacts])

  const filteredContacts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return contacts.filter((c) => {
      const fullName = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase()
      const email = (c.email || '').toLowerCase()
      const phone = (c.phone || '').toLowerCase()
      const matchesSearch = !q || fullName.includes(q) || email.includes(q) || phone.includes(q)
      if (!matchesSearch) return false
      if (roleFilter === 'ALL') return true
      if (roleFilter === 'INCOMPLETE') return !c.email || !c.phone
      return normalizeRoleBucket(c.role_type) === roleFilter
    })
  }, [contacts, searchQuery, roleFilter])

  const handleCopy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const handleConfirmDelete = async () => {
    if (!contactToDelete) return
    setDeletingId(contactToDelete.id)
    setDeleteError(null)
    const res = await deleteContact(contactToDelete.id)
    setDeletingId(null)
    setContactToDelete(null)
    if (res.error) {
      setDeleteError(res.error)
    } else {
      router.refresh()
    }
  }

  const roleTabs: Array<{ id: RoleBucket; label: string }> = [
    { id: 'ALL', label: 'Todos' },
    { id: 'REALTOR', label: 'Realtors' },
    { id: 'LENDER', label: 'Lenders' },
    { id: 'TITLE', label: 'Title' },
    { id: 'ESCROW', label: 'Escrow' },
    { id: 'INSPECTOR', label: 'Inspectors' },
    { id: 'CLIENT', label: 'Clientes' },
    { id: 'INCOMPLETE', label: 'Sin Email/Tel' },
  ]

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
            Directorio Profesional
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-brand-black tracking-tight mt-0.5">
            Contactos y Aliados
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Gestiona realtors, lenders, compañías de título, inspectores y clientes con acceso rápido por llamada, WhatsApp y correo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingContact(null)
            setShowForm(true)
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-gold text-brand-black font-semibold text-sm rounded-lg hover:bg-gold-hover transition-colors shadow-xs min-h-[44px] shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo Contacto</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-gray-200/80 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Total Red</p>
          <p className="text-2xl font-bold text-brand-black mt-1">{stats.ALL}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-200/80 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Realtors &amp; Lenders</p>
          <p className="text-2xl font-bold text-brand-black mt-1">{stats.REALTOR + stats.LENDER}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-200/80 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Title &amp; Escrow</p>
          <p className="text-2xl font-bold text-brand-black mt-1">{stats.TITLE + stats.ESCROW}</p>
        </div>
        <button
          type="button"
          onClick={() => setRoleFilter(roleFilter === 'INCOMPLETE' ? 'ALL' : 'INCOMPLETE')}
          className={`text-left rounded-xl p-4 border transition-all shadow-2xs ${
            roleFilter === 'INCOMPLETE'
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-gray-200/80 hover:border-amber-300'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Falta Email o Tel
          </p>
          <p className={`text-2xl font-bold mt-1 ${stats.INCOMPLETE > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {stats.INCOMPLETE}
          </p>
        </button>
      </div>

      {deleteError && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{deleteError}</span>
          </div>
          <button onClick={() => setDeleteError(null)} className="font-semibold text-xs underline">
            Cerrar
          </button>
        </div>
      )}

      {/* Search, Role Pills & View Toggle */}
      {contacts.length > 0 && (
        <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar por nombre, correo o teléfono..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-gold min-h-[42px]"
              />
            </div>

            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'grid' ? 'bg-white text-brand-black shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Tarjetas
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'table' ? 'bg-white text-brand-black shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <List className="w-3.5 h-3.5" /> Tabla
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
            {roleTabs.map((tab) => {
              const count = stats[tab.id]
              const active = roleFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-brand-black text-brand-gold'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${active ? 'bg-white/15 text-brand-gold' : 'bg-white text-gray-600'}`}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Contacts Content */}
      {contacts.length === 0 ? (
        <EmptyState
          title="No hay contactos registrados"
          description="Construye tu directorio agregando realtors, lenders, compañías de título y clientes."
          icon={Users}
          actionLabel="Nuevo Contacto"
          onAction={() => {
            setEditingContact(null)
            setShowForm(true)
          }}
        />
      ) : filteredContacts.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200/80 p-10 text-center">
          <Users className="w-10 h-10 mx-auto text-gray-300 mb-2" />
          <p className="text-sm font-semibold text-brand-black">Sin coincidencias</p>
          <p className="text-xs text-gray-500 mt-1">
            No encontramos contactos con ese filtro o búsqueda.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredContacts.map((contact) => {
            const meta = getRoleMeta(contact.role_type)
            const initials = `${contact.first_name?.charAt(0) || ''}${contact.last_name?.charAt(0) || ''}`.toUpperCase() || '?'
            const fullName = `${contact.first_name} ${contact.last_name || ''}`.trim()
            const missingInfo = !contact.email || !contact.phone

            return (
              <div
                key={contact.id}
                className="bg-white rounded-xl border border-gray-200/80 hover:border-gray-300 shadow-2xs transition-all flex flex-col justify-between overflow-hidden"
              >
                <div className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-11 h-11 rounded-full border flex items-center justify-center font-bold text-sm shrink-0 ${meta.avatarClass}`}>
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-brand-black truncate">{fullName}</h3>
                        <span className={`inline-block mt-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingContact(contact)
                          setShowForm(true)
                        }}
                        className="p-1.5 text-gray-400 hover:text-brand-black hover:bg-gray-100 rounded-md transition-colors"
                        title="Editar Contacto"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setContactToDelete(contact)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        title="Eliminar Contacto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 bg-gray-50/80 px-3 py-2 rounded-lg border border-gray-100">
                      <div className="flex items-center gap-2 min-w-0 text-gray-700">
                        <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                        <span className="truncate">
                          {contact.email || <em className="text-amber-600">Sin correo electrónico</em>}
                        </span>
                      </div>
                      {contact.email && (
                        <button
                          type="button"
                          onClick={() => handleCopy(`email-${contact.id}`, contact.email!)}
                          className="text-gray-400 hover:text-brand-black shrink-0"
                          title="Copiar correo"
                        >
                          {copiedKey === `email-${contact.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-gray-50/80 px-3 py-2 rounded-lg border border-gray-100">
                      <div className="flex items-center gap-2 min-w-0 text-gray-700">
                        <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                        <span className="truncate">
                          {contact.phone || <em className="text-amber-600">Sin teléfono</em>}
                        </span>
                      </div>
                      {contact.phone && (
                        <button
                          type="button"
                          onClick={() => handleCopy(`phone-${contact.id}`, contact.phone!)}
                          className="text-gray-400 hover:text-brand-black shrink-0"
                          title="Copiar teléfono"
                        >
                          {copiedKey === `phone-${contact.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Actions Footer */}
                <div className="px-5 py-2.5 bg-gray-50/60 border-t border-gray-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {contact.phone && (
                      <a
                        href={`tel:${contact.phone}`}
                        title="Llamar"
                        className="p-1.5 rounded-md bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {contact.phone && (
                      <a
                        href={`https://wa.me/${contact.phone.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="WhatsApp"
                        className="p-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {contact.email && (
                      <a
                        href={`mailto:${contact.email}`}
                        title="Enviar Correo"
                        className="p-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  {missingInfo && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingContact(contact)
                        setShowForm(true)
                      }}
                      className="text-[11px] font-semibold text-amber-700 hover:underline"
                    >
                      + Completar datos
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="bg-white border border-gray-200/80 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50/80">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Contacto</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Rol</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Email / Teléfono</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Acciones</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {filteredContacts.map((contact) => {
                  const meta = getRoleMeta(contact.role_type)
                  return (
                    <tr key={contact.id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-semibold text-brand-black">
                          {contact.first_name} {contact.last_name}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 inline-flex text-xs font-semibold rounded-full border ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-600 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-gray-400" />
                          <span>{contact.email || <em className="text-amber-600">Sin correo</em>}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-gray-400" />
                          <span>{contact.phone || <em className="text-amber-600">Sin teléfono</em>}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingContact(contact)
                              setShowForm(true)
                            }}
                            className="p-1.5 text-gray-500 hover:text-brand-black hover:bg-gray-100 rounded-md"
                            title="Editar"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setContactToDelete(contact)}
                            className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                            title="Eliminar"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {contactToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 border border-gray-100">
            <h3 className="text-lg font-bold text-brand-black">¿Eliminar Contacto?</h3>
            <p className="text-sm text-gray-600 mt-2">
              ¿Estás seguro de eliminar a <strong>{contactToDelete.first_name} {contactToDelete.last_name}</strong>? Si está vinculado a una transacción activa, primero deberás desvincularlo.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setContactToDelete(null)}
                disabled={deletingId !== null}
                className="px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deletingId !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                {deletingId && <Loader2 className="w-4 h-4 animate-spin" />}
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <ContactForm
          initialData={editingContact}
          onClose={() => {
            setShowForm(false)
            setEditingContact(null)
          }}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  )
}

'use client'

import { useState } from 'react'
import {
  Mail,
  CheckSquare,
  Plus,
  X,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import {
  createEmailTemplate,
  updateEmailTemplate,
  deleteEmailTemplate,
} from '@/app/actions/templates'
import {
  createTaskTemplate,
  updateTaskTemplate,
  deleteTaskTemplate,
  createTaskTemplateItem,
  deleteTaskTemplateItem,
} from '@/app/actions/settings'
import { EmptyState } from '@/components/ui/EmptyState'
import { useRouter } from 'next/navigation'

interface EmailTemplateItem {
  id: string
  name: string
  subject?: string
  body?: string
  subject_template?: string
  body_template?: string
}

interface TaskTemplateSubItem {
  id: string
  template_id: string
  title: string
  description?: string | null
  category?: string | null
  priority?: string | null
}

interface TaskTemplateItem {
  id: string
  name: string
  description?: string | null
  transaction_side?: string | null
  condition_financing_type?: string | null
  condition_property_type?: string | null
  items?: TaskTemplateSubItem[]
}

export function TemplatesClient({
  initialEmailTemplates,
  initialTaskTemplates,
}: {
  initialEmailTemplates: EmailTemplateItem[]
  initialTaskTemplates: TaskTemplateItem[]
}) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'email' | 'task'>('email')

  // Email template modal state
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false)
  const [editingEmail, setEditingEmail] = useState<EmailTemplateItem | null>(null)
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false)
  const [deletingEmailId, setDeletingEmailId] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)

  // Task template modal state
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false)
  const [editingTaskTemplate, setEditingTaskTemplate] = useState<TaskTemplateItem | null>(null)
  const [isTaskSubmitting, setIsTaskSubmitting] = useState(false)
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)

  // Expanded task template items & inline add item state
  const [expandedTemplateId, setExpandedTemplateId] = useState<string | null>(
    initialTaskTemplates[0]?.id || null
  )
  const [newItemTitle, setNewItemTitle] = useState('')
  const [newItemCategory, setNewItemCategory] = useState('GENERAL')
  const [newItemPriority, setNewItemPriority] = useState('HIGH')
  const [addingItemFor, setAddingItemFor] = useState<string | null>(null)

  // Email handlers
  const handleEmailSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsEmailSubmitting(true)
    setEmailError(null)

    const formData = new FormData(e.currentTarget)
    const result = editingEmail
      ? await updateEmailTemplate(editingEmail.id, formData)
      : await createEmailTemplate(formData)

    if (result.error) {
      setEmailError(result.error)
      setIsEmailSubmitting(false)
    } else {
      setIsEmailModalOpen(false)
      setEditingEmail(null)
      setIsEmailSubmitting(false)
      router.refresh()
    }
  }

  const handleDeleteEmail = async (id: string, name: string) => {
    if (!window.confirm(`¿Eliminar la plantilla de correo "${name}"?`)) return
    setDeletingEmailId(id)
    const result = await deleteEmailTemplate(id)
    setDeletingEmailId(null)
    if (result?.error) alert(result.error)
    else router.refresh()
  }

  // Task template handlers
  const handleTaskSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsTaskSubmitting(true)
    setTaskError(null)

    const formData = new FormData(e.currentTarget)
    const result = editingTaskTemplate
      ? await updateTaskTemplate(editingTaskTemplate.id, formData)
      : await createTaskTemplate(formData)

    if (result.error) {
      setTaskError(result.error)
      setIsTaskSubmitting(false)
    } else {
      setIsTaskModalOpen(false)
      setEditingTaskTemplate(null)
      setIsTaskSubmitting(false)
      router.refresh()
    }
  }

  const handleDeleteTaskTemplate = async (id: string, name: string) => {
    if (!window.confirm(`¿Eliminar la plantilla de tareas "${name}"?`)) return
    setDeletingTaskId(id)
    const result = await deleteTaskTemplate(id)
    setDeletingTaskId(null)
    if (result?.error) alert(result.error)
    else router.refresh()
  }

  const handleAddTemplateItem = async (templateId: string) => {
    if (!newItemTitle.trim()) return
    setAddingItemFor(templateId)
    const res = await createTaskTemplateItem(templateId, {
      title: newItemTitle,
      category: newItemCategory,
      priority: newItemPriority,
    })
    setAddingItemFor(null)
    if (res.error) {
      alert(res.error)
    } else {
      setNewItemTitle('')
      router.refresh()
    }
  }

  const handleDeleteTemplateItem = async (itemId: string) => {
    const res = await deleteTaskTemplateItem(itemId)
    if (res.error) alert(res.error)
    else router.refresh()
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
            Automatización y Comunicación
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-brand-black tracking-tight mt-0.5">
            Templates
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Administra en un solo lugar tus plantillas de correo y tus checklists automáticos de tareas.
          </p>
        </div>

        {activeTab === 'email' ? (
          <button
            type="button"
            onClick={() => {
              setEditingEmail(null)
              setEmailError(null)
              setIsEmailModalOpen(true)
            }}
            className="inline-flex items-center px-4 py-2.5 text-sm font-semibold bg-brand-gold text-brand-black rounded-lg hover:bg-gold-hover transition-colors shadow-xs min-h-[42px]"
          >
            <Plus className="w-4 h-4 mr-2" />
            Nueva Plantilla Email
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditingTaskTemplate(null)
              setTaskError(null)
              setIsTaskModalOpen(true)
            }}
            className="inline-flex items-center px-4 py-2.5 text-sm font-semibold bg-brand-gold text-brand-black rounded-lg hover:bg-gold-hover transition-colors shadow-xs min-h-[42px]"
          >
            <Plus className="w-4 h-4 mr-2" />
            Nueva Plantilla Tareas
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200 flex space-x-2">
        <button
          type="button"
          onClick={() => setActiveTab('email')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors min-h-[44px] ${
            activeTab === 'email'
              ? 'border-brand-gold text-brand-black'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Mail className="w-4 h-4" />
          <span>Email Templates</span>
          <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-700">
            {initialEmailTemplates.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('task')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors min-h-[44px] ${
            activeTab === 'task'
              ? 'border-brand-gold text-brand-black'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <CheckSquare className="w-4 h-4" />
          <span>Task Templates (Checklists)</span>
          <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-700">
            {initialTaskTemplates.length}
          </span>
        </button>
      </div>

      {/* TAB 1: EMAIL TEMPLATES */}
      {activeTab === 'email' && (
        <>
          {initialEmailTemplates.length === 0 ? (
            <EmptyState
              title="No hay plantillas de correo"
              description="Crea plantillas de correo para agilizar tus comunicaciones con clientes, realtors y título."
              icon={Mail}
              actionLabel="Nueva Plantilla Email"
              onAction={() => {
                setEditingEmail(null)
                setIsEmailModalOpen(true)
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {initialEmailTemplates.map((t) => (
                <div
                  key={t.id}
                  className="bg-white border border-gray-200/80 rounded-xl p-5 hover:border-gray-300 shadow-2xs transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-bold text-brand-black">{t.name}</h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            setEditingEmail(t)
                            setIsEmailModalOpen(true)
                          }}
                          className="p-1.5 text-gray-400 hover:text-brand-black hover:bg-gray-100 rounded transition-colors"
                          title="Editar Plantilla"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteEmail(t.id, t.name)}
                          disabled={deletingEmailId === t.id}
                          className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                          title="Eliminar Plantilla"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-gray-700 mb-3 font-semibold">
                      Asunto: {t.subject_template || t.subject}
                    </p>
                    <div className="text-xs text-gray-600 line-clamp-4 bg-gray-50 p-3 rounded-lg border border-gray-100 whitespace-pre-wrap">
                      {t.body_template || t.body}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 2: TASK TEMPLATES */}
      {activeTab === 'task' && (
        <>
          {initialTaskTemplates.length === 0 ? (
            <EmptyState
              title="No hay plantillas de tareas"
              description="Crea checklists automáticos según el lado (Buyer/Listing), financiamiento (FHA/VA/Cash) o tipo de propiedad."
              icon={CheckSquare}
              actionLabel="Nueva Plantilla Tareas"
              onAction={() => {
                setEditingTaskTemplate(null)
                setIsTaskModalOpen(true)
              }}
            />
          ) : (
            <div className="space-y-4">
              {initialTaskTemplates.map((t) => {
                const isExpanded = expandedTemplateId === t.id
                const items = t.items || []

                return (
                  <div
                    key={t.id}
                    className="bg-white border border-gray-200/80 rounded-xl overflow-hidden shadow-2xs"
                  >
                    <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/50 transition-colors">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-brand-black">{t.name}</h3>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold">
                            {items.length} {items.length === 1 ? 'tarea' : 'tareas'}
                          </span>
                        </div>
                        {t.description && (
                          <p className="text-xs text-gray-500">{t.description}</p>
                        )}
                        <div className="flex gap-2 pt-1 flex-wrap">
                          {t.transaction_side && (
                            <span className="text-[11px] font-medium px-2 py-0.5 bg-blue-50 text-blue-700 rounded border border-blue-100">
                              Side: {t.transaction_side}
                            </span>
                          )}
                          {t.condition_financing_type && (
                            <span className="text-[11px] font-medium px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded border border-emerald-100">
                              Financing: {t.condition_financing_type}
                            </span>
                          )}
                          {t.condition_property_type && (
                            <span className="text-[11px] font-medium px-2 py-0.5 bg-purple-50 text-purple-700 rounded border border-purple-100">
                              Property: {t.condition_property_type}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTemplateId(isExpanded ? null : t.id)
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-brand-black rounded-lg transition-colors"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" /> Ocultar Tareas
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" /> Ver / Editar Tareas
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTaskTemplate(t)
                            setIsTaskModalOpen(true)
                          }}
                          className="p-2 text-gray-500 hover:text-brand-black hover:bg-gray-100 rounded-lg transition-colors"
                          title="Editar Reglas de Plantilla"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTaskTemplate(t.id, t.name)}
                          disabled={deletingTaskId === t.id}
                          className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                          title="Eliminar Plantilla"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-gray-100 bg-gray-50/50 p-5 space-y-4">
                        {items.length === 0 ? (
                          <p className="text-xs text-gray-500 italic">
                            Esta plantilla aún no tiene tareas. Agrega la primera abajo.
                          </p>
                        ) : (
                          <ul className="divide-y divide-gray-200/70 bg-white rounded-lg border border-gray-200/80">
                            {items.map((item) => (
                              <li
                                key={item.id}
                                className="px-4 py-2.5 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <CheckSquare className="w-4 h-4 text-brand-gold shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-brand-black truncate">
                                      {item.title}
                                    </p>
                                    <div className="flex items-center gap-2 text-[11px] text-gray-500">
                                      {item.category && <span>{item.category}</span>}
                                      {item.priority && <span>· {item.priority}</span>}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTemplateItem(item.id)}
                                  className="p-1.5 text-gray-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors shrink-0"
                                  title="Quitar tarea de la plantilla"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        {/* Inline Add Task Item */}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            placeholder="Nueva tarea automática (ej. Confirmar HOA Approval)..."
                            value={newItemTitle}
                            onChange={(e) => setNewItemTitle(e.target.value)}
                            className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-brand-gold"
                          />
                          <select
                            value={newItemCategory}
                            onChange={(e) => setNewItemCategory(e.target.value)}
                            className="px-2.5 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                          >
                            <option value="GENERAL">General</option>
                            <option value="FINANCING">Financing</option>
                            <option value="INSPECTION">Inspection</option>
                            <option value="TITLE">Title</option>
                            <option value="ESCROW">Escrow</option>
                            <option value="HOA/Condo">HOA/Condo</option>
                            <option value="CLOSING">Closing</option>
                          </select>
                          <select
                            value={newItemPriority}
                            onChange={(e) => setNewItemPriority(e.target.value)}
                            className="px-2.5 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                          >
                            <option value="HIGH">High</option>
                            <option value="MEDIUM">Medium</option>
                            <option value="LOW">Low</option>
                          </select>
                          <button
                            type="button"
                            disabled={addingItemFor === t.id || !newItemTitle.trim()}
                            onClick={() => handleAddTemplateItem(t.id)}
                            className="px-4 py-2 text-xs font-semibold bg-brand-black text-white rounded-lg hover:bg-gray-800 disabled:opacity-50 shrink-0"
                          >
                            {addingItemFor === t.id ? 'Agregando...' : '+ Agregar Tarea'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Email Template Modal */}
      {isEmailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-6 border-b border-gray-100 shrink-0">
              <h2 className="text-lg font-semibold text-brand-black">
                {editingEmail ? 'Editar Plantilla de Correo' : 'Nueva Plantilla de Correo'}
              </h2>
              <button
                onClick={() => {
                  setIsEmailModalOpen(false)
                  setEditingEmail(null)
                }}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
              {emailError && (
                <div className="p-3 text-sm text-red-700 bg-red-50 rounded-md border border-red-100">
                  {emailError}
                </div>
              )}

              <div>
                <label htmlFor="email_name" className="block text-sm font-medium text-gray-700 mb-1">
                  Nombre de la Plantilla *
                </label>
                <input
                  type="text"
                  name="name"
                  id="email_name"
                  required
                  defaultValue={editingEmail?.name || ''}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-gold outline-none"
                  placeholder="e.g. Introduction to Seller"
                />
              </div>

              <div>
                <label htmlFor="email_subject" className="block text-sm font-medium text-gray-700 mb-1">
                  Asunto (Subject) *
                </label>
                <input
                  type="text"
                  name="subject"
                  id="email_subject"
                  required
                  defaultValue={editingEmail?.subject_template || editingEmail?.subject || ''}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-gold outline-none"
                  placeholder="e.g. Introduction - {{property_address}}"
                />
              </div>

              <div>
                <label htmlFor="email_body" className="block text-sm font-medium text-gray-700 mb-1">
                  Cuerpo del Correo *
                </label>
                <textarea
                  name="body"
                  id="email_body"
                  rows={6}
                  required
                  defaultValue={editingEmail?.body_template || editingEmail?.body || ''}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-gold outline-none"
                  placeholder="Hello {{buyer_name}}, welcome to the transaction..."
                />
                <p className="mt-1 text-xs text-text-muted">
                  Variables disponibles: <code>&#123;&#123;property_address&#125;&#125;</code>,{' '}
                  <code>&#123;&#123;closing_date&#125;&#125;</code>,{' '}
                  <code>&#123;&#123;buyer_name&#125;&#125;</code>,{' '}
                  <code>&#123;&#123;seller_name&#125;&#125;</code>
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsEmailModalOpen(false)
                    setEditingEmail(null)
                  }}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isEmailSubmitting}
                  className="px-4 py-2 text-sm font-semibold bg-brand-gold text-brand-black hover:bg-gold-hover rounded-lg transition-colors disabled:opacity-50"
                >
                  {isEmailSubmitting ? 'Guardando...' : editingEmail ? 'Actualizar' : 'Crear Plantilla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Template Modal */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-brand-black">
                {editingTaskTemplate ? 'Editar Plantilla de Tareas' : 'Nueva Plantilla de Tareas'}
              </h2>
              <button
                onClick={() => {
                  setIsTaskModalOpen(false)
                  setEditingTaskTemplate(null)
                }}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTaskSubmit} className="p-6 space-y-4">
              {taskError && (
                <div className="p-3 text-sm text-red-700 bg-red-50 rounded-md border border-red-100">
                  {taskError}
                </div>
              )}

              <div>
                <label htmlFor="task_tpl_name" className="block text-sm font-medium text-gray-700 mb-1">
                  Nombre de la Plantilla *
                </label>
                <input
                  type="text"
                  name="name"
                  id="task_tpl_name"
                  required
                  defaultValue={editingTaskTemplate?.name || ''}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-gold outline-none"
                  placeholder="e.g. Standard Buyer Tasks"
                />
              </div>

              <div>
                <label htmlFor="task_tpl_desc" className="block text-sm font-medium text-gray-700 mb-1">
                  Descripción
                </label>
                <textarea
                  name="description"
                  id="task_tpl_desc"
                  rows={2}
                  defaultValue={editingTaskTemplate?.description || ''}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-gold outline-none"
                  placeholder="Descripción opcional"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="transaction_side" className="block text-sm font-medium text-gray-700 mb-1">
                    Side
                  </label>
                  <select
                    name="transaction_side"
                    id="transaction_side"
                    defaultValue={editingTaskTemplate?.transaction_side || ''}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                  >
                    <option value="">Any</option>
                    <option value="BUYER">Buyer</option>
                    <option value="LISTING">Listing (Seller)</option>
                    <option value="DUAL">Dual</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="condition_financing_type" className="block text-sm font-medium text-gray-700 mb-1">
                    Financing
                  </label>
                  <select
                    name="condition_financing_type"
                    id="condition_financing_type"
                    defaultValue={editingTaskTemplate?.condition_financing_type || ''}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                  >
                    <option value="">Any</option>
                    <option value="CASH">Cash</option>
                    <option value="CONVENTIONAL">Conventional</option>
                    <option value="FHA">FHA</option>
                    <option value="VA">VA</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="condition_property_type" className="block text-sm font-medium text-gray-700 mb-1">
                  Property Type
                </label>
                <select
                  name="condition_property_type"
                  id="condition_property_type"
                  defaultValue={editingTaskTemplate?.condition_property_type || ''}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                >
                  <option value="">Any</option>
                  <option value="SINGLE_FAMILY">Single Family</option>
                  <option value="CONDO">Condo</option>
                  <option value="MANUFACTURED">Manufactured Home</option>
                  <option value="NEW_CONSTRUCTION">New Construction</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="pt-4 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsTaskModalOpen(false)
                    setEditingTaskTemplate(null)
                  }}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 border border-gray-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isTaskSubmitting}
                  className="px-4 py-2 text-sm font-semibold bg-brand-gold text-brand-black rounded-lg hover:bg-gold-hover disabled:opacity-50"
                >
                  {isTaskSubmitting ? 'Guardando...' : editingTaskTemplate ? 'Actualizar' : 'Crear Plantilla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

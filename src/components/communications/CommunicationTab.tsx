'use client'

import { useState } from 'react'
import { EmailComposer } from '@/components/communications/EmailComposer'
import { Transaction, EmailTemplate, CommunicationLog, CommunicationLogType } from '@/types'
import { Mail, Phone, MessageSquare, FileText, Calendar, Plus, X } from 'lucide-react'
import { createCommunicationLog } from '@/app/actions/communications'
import { recordLenderCheckin } from '@/app/actions/billing'
import { useRouter } from 'next/navigation'

interface CommunicationPageProps {
  transaction: Transaction
  templates: EmailTemplate[]
  logs: CommunicationLog[]
}

export function CommunicationTab({ transaction, templates, logs }: CommunicationPageProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'log' | 'compose'>('log')
  const [isLogModalOpen, setIsLogModalOpen] = useState(false)
  const [logType, setLogType] = useState<CommunicationLogType>('Call')
  const [logSubject, setLogSubject] = useState('')
  const [logSummary, setLogSummary] = useState('')
  const [logFollowUp, setLogFollowUp] = useState('')
  const [logWaitingOn, setLogWaitingOn] = useState('')
  const [isLogging, setIsLogging] = useState(false)

  // LOA Weekly Lender Check-in state
  const [lenderStatus, setLenderStatus] = useState(transaction.lender_checkin_status || 'IN_PROCESSING')
  const [lenderNotes, setLenderNotes] = useState(transaction.lender_checkin_notes || '')
  const [isSavingLender, setIsSavingLender] = useState(false)

  // Extract contacts from transaction
  interface ContactItem {
    first_name?: string | null
    last_name?: string | null
    email?: string | null
  }

  const tx = (transaction || {}) as unknown as Transaction & {
    buyer_agent?: ContactItem | null
    listing_agent?: ContactItem | null
    escrow_agent?: ContactItem | null
    title_company?: ContactItem | null
    lender?: ContactItem | null
    assigned_tc?: { name?: string | null; email?: string | null } | null
  }
  const additionalData = {
    realtor_name: tx.buyer_agent?.first_name ? `${tx.buyer_agent.first_name} ${tx.buyer_agent.last_name}` : 
                 (tx.listing_agent?.first_name ? `${tx.listing_agent.first_name} ${tx.listing_agent.last_name}` : ''),
    title_contact: tx.escrow_agent?.first_name ? `${tx.escrow_agent.first_name} ${tx.escrow_agent.last_name}` : '',
    title_company: tx.title_company?.first_name ? `${tx.title_company.first_name} ${tx.title_company.last_name}` : '',
    lender_name: tx.lender?.first_name ? `${tx.lender.first_name} ${tx.lender.last_name}` : '',
    tc_name: tx.assigned_tc?.name || tx.assigned_tc?.email || 'Transaction Coordinator',
  }
  
  const recipientOptions = [
    tx.buyer_email,
    tx.seller_email,
    tx.buyer_agent?.email,
    tx.listing_agent?.email,
    tx.escrow_agent?.email,
    tx.lender?.email,
    tx.title_company?.email,
  ].filter(Boolean) as string[]

  const handleCreateActivityLog = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!logSummary.trim()) return
    setIsLogging(true)
    await createCommunicationLog({
      transaction_id: transaction.id,
      type: logType,
      method: logType,
      subject: logSubject.trim() || null,
      summary: logSummary.trim(),
      follow_up_date: logFollowUp ? new Date(logFollowUp).toISOString() : null,
      waiting_on: logWaitingOn.trim() || null,
    })
    setIsLogging(false)
    setIsLogModalOpen(false)
    setLogSubject('')
    setLogSummary('')
    setLogFollowUp('')
    setLogWaitingOn('')
    router.refresh()
  }

  const handleGenerateStageDraft = async (stage: 'UNDER_CONTRACT' | 'INSPECTION' | 'APPRAISAL' | 'CTC' | 'CLOSING_DAY') => {
    const addr = transaction.property_address || 'la propiedad'
    const buyer = transaction.buyer_names || 'Cliente'
    const closing = transaction.closing_date || 'TBD'
    const insp = transaction.inspection_deadline || 'TBD'

    const stageMap = {
      UNDER_CONTRACT: {
        subject: `[Under Contract] Bienvenida y Fechas Clave - ${addr}`,
        summary: `Borrador de presentación a todas las partes:\nPropiedad: ${addr}\nComprador: ${buyer}\nEffective Date: ${transaction.effective_date || 'TBD'}\nClosing Date: ${closing}`,
      },
      INSPECTION: {
        subject: `Recordatorio Período de Inspección - ${addr}`,
        summary: `Borrador de recordatorio: El período de inspección vence el ${insp}. Por favor confirmar reparaciones o créditos antes de las 5:00 PM.`,
      },
      APPRAISAL: {
        subject: `Seguimiento de Appraisal & Préstamo - ${addr}`,
        summary: `Borrador para Lender (${additionalData.lender_name || 'Loan Officer'}): Confirmar estado de orden/recepción de appraisal para cierre el ${closing}.`,
      },
      CTC: {
        subject: `Clear to Close (CTC) - ${addr}`,
        summary: `Borrador de aviso Clear to Close para todas las partes. Preparando Closing Disclosure (CD) y coordinación con Title (${additionalData.title_company || 'Title Co'}).`,
      },
      CLOSING_DAY: {
        subject: `Logística del Día de Cierre - ${addr} (${closing})`,
        summary: `Borrador de logística de cierre para ${buyer}: Confirmar hora, dirección de la compañía de título, identificación vigente y verificación telefónica de wire instructions.`,
      },
    }

    const chosen = stageMap[stage]
    await createCommunicationLog({
      transaction_id: transaction.id,
      type: 'Email Draft',
      method: 'Email',
      subject: chosen.subject,
      summary: chosen.summary,
    })
    router.refresh()
  }

  const getLogIcon = (type: string) => {
    switch (type) {
      case 'Email Draft':
      case 'Email Sent':
      case 'Email Received':
        return <Mail className="w-4 h-4" />
      case 'Call':
        return <Phone className="w-4 h-4" />
      case 'SMS':
        return <MessageSquare className="w-4 h-4" />
      case 'Note':
        return <FileText className="w-4 h-4" />
      default:
        return <Calendar className="w-4 h-4" />
    }
  }

  const getLogColor = (type: string) => {
    switch (type) {
      case 'Email Draft': return 'bg-gray-100 text-gray-600 border-gray-200'
      case 'Email Sent': return 'bg-blue-50 text-blue-600 border-blue-200'
      case 'Email Received': return 'bg-purple-50 text-purple-600 border-purple-200'
      case 'Call': return 'bg-green-50 text-green-600 border-green-200'
      case 'SMS': return 'bg-teal-50 text-teal-600 border-teal-200'
      case 'Note': return 'bg-yellow-50 text-yellow-600 border-yellow-200'
      default: return 'bg-gray-50 text-gray-600 border-gray-200'
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      
      {/* Header and Toggle */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-brand-black">Communication</h2>
          <p className="text-sm text-text-muted mt-1">Manage emails, calls, and logs for this transaction.</p>
        </div>
        
        <div className="flex bg-gray-100 p-1 rounded-lg border border-gray-200">
          <button 
            onClick={() => setActiveTab('log')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
              activeTab === 'log' ? 'bg-white shadow-sm text-brand-black' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            History Log
          </button>
          <button 
            onClick={() => setActiveTab('compose')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
              activeTab === 'compose' ? 'bg-white shadow-sm text-brand-black' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Compose Email
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Main Content Area */}
        <div className="lg:col-span-2">
          {activeTab === 'compose' ? (
            <EmailComposer 
              transaction={transaction} 
              templates={templates} 
              additionalData={additionalData}
              recipientOptions={recipientOptions}
              onSuccess={() => setActiveTab('log')}
            />
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-200 bg-gray-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-semibold text-brand-black">Activity History</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Generar borrador por etapa"
                    defaultValue=""
                    onChange={(e) => {
                      const v = e.target.value as 'UNDER_CONTRACT' | 'INSPECTION' | 'APPRAISAL' | 'CTC' | 'CLOSING_DAY' | ''
                      if (v) {
                        handleGenerateStageDraft(v)
                        e.target.value = ''
                      }
                    }}
                    className="text-xs font-medium border border-gray-300 rounded-md px-2.5 py-1.5 bg-white text-brand-black focus:ring-brand-gold"
                  >
                    <option value="">+ Borrador por Etapa...</option>
                    <option value="UNDER_CONTRACT">1. Under Contract (Bienvenida)</option>
                    <option value="INSPECTION">2. Recordatorio Inspección</option>
                    <option value="APPRAISAL">3. Aviso de Appraisal</option>
                    <option value="CTC">4. Clear to Close (CTC)</option>
                    <option value="CLOSING_DAY">5. Logística Día de Cierre</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setIsLogModalOpen(true)}
                    className="flex items-center gap-1 text-sm text-brand-gold font-medium hover:underline"
                  >
                    <Plus className="w-4 h-4" /> Log Activity
                  </button>
                </div>
              </div>
              
              <div className="p-0">
                {logs.length === 0 ? (
                  <div className="p-8 text-center text-text-muted">
                    No communication logged yet. Compose an email or log an activity.
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {logs.map(log => (
                      <li key={log.id} className="p-5 hover:bg-gray-50 transition-colors">
                        <div className="flex items-start gap-4">
                          <div className={`mt-1 p-2 rounded-full border ${getLogColor(log.type)}`}>
                            {getLogIcon(log.type)}
                          </div>
                          <div className="flex-1">
                            <div className="flex justify-between items-start mb-1">
                              <h4 className="font-semibold text-brand-black text-sm">
                                {log.type} {log.subject ? `- ${log.subject}` : ''}
                              </h4>
                              <span className="text-xs text-gray-500">
                                {new Date(log.created_at).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-sm text-gray-600 whitespace-pre-wrap">{log.summary}</p>
                            
                            {(log.follow_up_date || log.waiting_on) && (
                              <div className="mt-3 flex gap-3 flex-wrap">
                                {log.follow_up_date && (
                                  <span className="inline-flex items-center gap-1 text-xs px-2 py-1 bg-red-50 text-red-700 border border-red-100 rounded">
                                    <Calendar className="w-3 h-3" /> Follow-up: {new Date(log.follow_up_date).toLocaleDateString()}
                                  </span>
                                )}
                                {log.waiting_on && (
                                  <span className="inline-flex items-center gap-1 text-xs px-2 py-1 bg-yellow-50 text-yellow-700 border border-yellow-100 rounded">
                                    Waiting on: {log.waiting_on}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Info */}
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="font-semibold text-brand-black mb-3">Quick Reference</h3>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-gray-500 block text-xs">Buyer</span>
                <span className="font-medium block">{transaction.buyer_names || 'N/A'}</span>
                {transaction.buyer_email && <span className="text-xs text-gray-500 block">{transaction.buyer_email}</span>}
                {transaction.buyer_phone && <span className="text-xs text-gray-500 block">{transaction.buyer_phone}</span>}
              </div>
              <div>
                <span className="text-gray-500 block text-xs">Seller</span>
                <span className="font-medium block">{transaction.seller_names || 'N/A'}</span>
                {transaction.seller_email && <span className="text-xs text-gray-500 block">{transaction.seller_email}</span>}
                {transaction.seller_phone && <span className="text-xs text-gray-500 block">{transaction.seller_phone}</span>}
              </div>
              <div>
                <span className="text-gray-500 block text-xs">Property</span>
                <span className="font-medium">{transaction.property_address}</span>
              </div>
            </div>
          </div>

          {/* Weekly LOA Lender Check-in Card */}
          {transaction.financing_type !== 'CASH' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-brand-black text-sm">
                  Seguimiento Semanal Lender (LOA)
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                  {transaction.financing_type || 'CONV'}
                </span>
              </div>

              {transaction.lender_last_checkin_at && (
                <p className="text-[11px] text-gray-500">
                  Último check-in:{' '}
                  {new Date(transaction.lender_last_checkin_at).toLocaleDateString('en-US', {
                    timeZone: 'America/New_York',
                    month: 'short',
                    day: 'numeric',
                  })}
                </p>
              )}

              <button
                type="button"
                disabled={isSavingLender}
                onClick={async () => {
                  if (!transaction.id) return
                  setIsSavingLender(true)
                  await recordLenderCheckin(transaction.id, {
                    status: lenderStatus,
                    createOutreachDraft: true,
                  })
                  setIsSavingLender(false)
                  router.refresh()
                }}
                className="w-full py-2 px-3 text-xs font-semibold bg-brand-gold text-brand-black hover:bg-gold-hover rounded-lg transition-colors disabled:opacity-50"
              >
                + Borrador Check-in Semanal ({transaction.financing_type || 'CONV'})
              </button>

              <div className="pt-2 border-t border-gray-100 space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                  Registrar Respuesta del Loan Officer
                </label>
                <select
                  value={lenderStatus}
                  onChange={(e) => setLenderStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                >
                  <option value="IN_PROCESSING">In Processing</option>
                  <option value="APPRAISAL_ORDERED">Appraisal Ordered / Pending</option>
                  <option value="UNDERWRITING">In Underwriting</option>
                  <option value="CONDITIONAL_APPROVAL">Conditional Approval</option>
                  <option value="CLEAR_TO_CLOSE">Clear to Close (CTC)</option>
                  <option value="DELAY_RISK">⚠️ Riesgo de Atraso</option>
                </select>
                <textarea
                  rows={2}
                  value={lenderNotes}
                  onChange={(e) => setLenderNotes(e.target.value)}
                  placeholder="Condiciones pendientes, fecha de appraisal o CTC..."
                  className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md"
                />
                <button
                  type="button"
                  disabled={isSavingLender}
                  onClick={async () => {
                    if (!transaction.id) return
                    setIsSavingLender(true)
                    await recordLenderCheckin(transaction.id, {
                      status: lenderStatus,
                      notes: lenderNotes,
                      createOutreachDraft: false,
                    })
                    setIsSavingLender(false)
                    router.refresh()
                  }}
                  className="w-full py-1.5 px-3 text-xs font-semibold bg-brand-black text-white hover:bg-gray-800 rounded-md transition-colors disabled:opacity-50"
                >
                  Guardar Respuesta del Lender
                </button>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Log Activity Modal */}
      {isLogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-lg font-semibold text-brand-black">Log Communication Activity</h3>
              <button onClick={() => setIsLogModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateActivityLog} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Activity Type</label>
                <select
                  value={logType}
                  onChange={(e) => setLogType(e.target.value as CommunicationLogType)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-brand-gold"
                >
                  <option value="Call">Call</option>
                  <option value="SMS">SMS / WhatsApp</option>
                  <option value="Email Received">Email Received</option>
                  <option value="Note">Internal Note</option>
                  <option value="Follow-Up">Follow-Up</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Subject / Topic</label>
                <input
                  type="text"
                  value={logSubject}
                  onChange={(e) => setLogSubject(e.target.value)}
                  placeholder="e.g. Confirmed inspection time with buyer"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-gold"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Summary / Details *</label>
                <textarea
                  required
                  rows={3}
                  value={logSummary}
                  onChange={(e) => setLogSummary(e.target.value)}
                  placeholder="Write details of the conversation or note..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-gold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Follow-up Date</label>
                  <input
                    type="date"
                    value={logFollowUp}
                    onChange={(e) => setLogFollowUp(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-gold"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Waiting On</label>
                  <input
                    type="text"
                    value={logWaitingOn}
                    onChange={(e) => setLogWaitingOn(e.target.value)}
                    placeholder="e.g. Lender"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-gold"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsLogModalOpen(false)}
                  className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLogging}
                  className="px-4 py-2 text-sm font-semibold text-brand-black bg-brand-gold hover:bg-gold-hover rounded-lg disabled:opacity-50"
                >
                  {isLogging ? 'Saving...' : 'Save Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

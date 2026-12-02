'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Pencil, Archive, ArchiveRestore, Trash2, CheckCircle2, RotateCcw, Sparkles } from 'lucide-react'
import { archiveTransaction, restoreTransaction, deleteTransaction, updateTransactionStatus } from '@/app/dashboard/transactions/actions'
import { FRBARExtractorModal } from '@/components/transactions/FRBARExtractorModal'

interface TransactionDetailActionsProps {
  id: string
  address: string
  status?: string
  isArchived?: boolean
  effectiveDate?: string | null
  closingDate?: string | null
  financingType?: string | null
}

export function TransactionDetailActions({
  id,
  address,
  status = 'ACTIVE',
  isArchived,
  effectiveDate,
  closingDate,
  financingType,
}: TransactionDetailActionsProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [extractorOpen, setExtractorOpen] = useState(false)

  const handleStatusChange = async (newStatus: string) => {
    if (newStatus === status) return
    setLoading(true)
    const res = await updateTransactionStatus(id, newStatus)
    setLoading(false)
    if (res?.error) {
      alert(res.error)
    } else {
      router.refresh()
    }
  }

  const handleArchive = async () => {
    if (!window.confirm(`¿Deseas archivar la transacción de "${address}"?`)) return
    setLoading(true)
    const res = await archiveTransaction(id)
    setLoading(false)
    if (res?.error) {
      alert(res.error)
    } else {
      router.push('/dashboard/transactions')
    }
  }

  const handleRestore = async () => {
    if (!window.confirm(`¿Deseas restaurar la transacción de "${address}" al listado activo?`)) return
    setLoading(true)
    const res = await restoreTransaction(id)
    setLoading(false)
    if (res?.error) {
      alert(res.error)
    } else {
      router.refresh()
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`¿Estás seguro de eliminar permanentemente la transacción "${address}"? Esta acción no se puede deshacer.`)) {
      return
    }
    setLoading(true)
    const res = await deleteTransaction(id)
    setLoading(false)
    if (res?.error) {
      alert(res.error)
    } else {
      router.push('/dashboard/transactions')
    }
  }

  const statusColorClass =
    status === 'DRAFT' ? 'bg-amber-100 text-amber-800 border-amber-200' :
    status === 'ACTIVE' ? 'bg-green-100 text-green-800 border-green-200' :
    status === 'PENDING' ? 'bg-yellow-100 text-yellow-800 border-yellow-200' :
    status === 'CLOSED' ? 'bg-blue-100 text-blue-800 border-blue-200' :
    'bg-gray-100 text-gray-800 border-gray-200'

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Estado de la transacción"
        value={status}
        disabled={loading}
        onChange={(e) => handleStatusChange(e.target.value)}
        className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-gold min-h-[40px] disabled:opacity-50 ${statusColorClass}`}
      >
        <option value="DRAFT">DRAFT (BORRADOR)</option>
        <option value="ACTIVE">ACTIVE</option>
        <option value="PENDING">PENDING</option>
        <option value="CLOSED">CLOSED</option>
        <option value="CANCELLED">CANCELLED</option>
      </select>

      {status !== 'CLOSED' ? (
        <button
          onClick={() => handleStatusChange('CLOSED')}
          disabled={loading}
          className="px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 focus:outline-none min-h-[40px] flex items-center gap-1.5 transition-colors disabled:opacity-50"
          title="Cerrar Transacción (Marcar como Closed)"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Cerrar (Close)</span>
        </button>
      ) : (
        <button
          onClick={() => handleStatusChange('ACTIVE')}
          disabled={loading}
          className="px-3 py-1.5 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-md hover:bg-green-100 focus:outline-none min-h-[40px] flex items-center gap-1.5 transition-colors disabled:opacity-50"
          title="Reabrir Transacción (Marcar como Active)"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reabrir (Active)</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => setExtractorOpen(true)}
        className="px-3 py-1.5 text-sm font-semibold text-brand-black bg-brand-gold/90 border border-brand-gold rounded-md hover:bg-gold-hover focus:outline-none min-h-[40px] flex items-center gap-1.5 shadow-sm transition-colors"
        title="Extraer Fechas y Tareas del Contrato PDF (FR/BAR)"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>Contrato PDF</span>
      </button>

      <Link 
        href={`/dashboard/transactions/${id}/edit`}
        className="px-3 py-1.5 text-sm font-medium text-brand-black bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none min-h-[40px] flex items-center gap-1.5 shadow-sm transition-colors"
      >
        <Pencil className="w-3.5 h-3.5 text-gray-500" />
        <span>Editar</span>
      </Link>
      {!isArchived ? (
        <button 
          onClick={handleArchive}
          disabled={loading}
          className="px-3 py-1.5 text-sm font-medium text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-md hover:bg-yellow-100 focus:outline-none min-h-[40px] flex items-center gap-1.5 transition-colors disabled:opacity-50"
          title="Archivar Transacción"
        >
          <Archive className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Archivar</span>
        </button>
      ) : (
        <button 
          onClick={handleRestore}
          disabled={loading}
          className="px-3 py-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 focus:outline-none min-h-[40px] flex items-center gap-1.5 transition-colors disabled:opacity-50"
          title="Restaurar Transacción"
        >
          <ArchiveRestore className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Restaurar</span>
        </button>
      )}
      <button 
        onClick={handleDelete}
        disabled={loading}
        className="px-3 py-1.5 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 focus:outline-none min-h-[40px] flex items-center gap-1.5 transition-colors disabled:opacity-50"
        title="Eliminar Transacción"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Eliminar</span>
      </button>

      <FRBARExtractorModal
        isOpen={extractorOpen}
        onClose={() => setExtractorOpen(false)}
        transactionId={id}
        propertyAddress={address}
        defaultEffectiveDate={effectiveDate}
        defaultClosingDate={closingDate}
        defaultFinancingType={financingType}
      />
    </div>
  )
}


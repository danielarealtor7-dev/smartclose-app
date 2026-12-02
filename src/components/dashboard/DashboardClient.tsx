'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  DollarSign,
  ListTodo,
  Plus,
  Upload,
  ArrowUpRight,
  Clock,
  Mail,
  Phone,
  MessageSquare,
  FileText,
  Users,
  Building2,
  TrendingUp,
  Copy,
  Check,
  Download,
  ShieldAlert,
} from 'lucide-react'
import { updateTransactionStatus } from '@/app/dashboard/transactions/actions'
import { updateTaskStatus } from '@/app/actions/tasks'
import { completeTransactionDate } from '@/app/actions/dates'
import { updateTCBilling, markPostCloseMilestone } from '@/app/actions/billing'
import {
  checkTransactionCompleteness,
  normalizeAddress,
  getAddressBaseWithoutSuffix,
} from '@/utils/address'

export interface DashboardTransaction {
  id: string
  property_address: string
  city?: string | null
  state?: string | null
  status: string
  price?: number | null
  commission_tc?: number | null
  emd_amount?: number | null
  financing_type?: string | null
  transaction_side?: string | null
  buyer_names?: string | null
  seller_names?: string | null
  effective_date?: string | null
  inspection_deadline?: string | null
  closing_date?: string | null
  created_at: string
  updated_at?: string | null
  tc_fee_status?: string | null
  tc_fee_payer?: string | null
  tc_fee_invoiced_at?: string | null
  tc_fee_paid_at?: string | null
  lender_last_checkin_at?: string | null
  lender_checkin_status?: string | null
  post_close_review_sent_at?: string | null
  post_close_referral_sent_at?: string | null
  post_close_anniversary_sent_at?: string | null
}

export interface DashboardUrgentItem {
  id: string
  kind: 'TASK' | 'DATE'
  rawId: string
  transactionId: string
  address: string
  title: string
  dueDate: string
  priority?: string
  waitingOn?: string | null
}

export interface DashboardRecentLog {
  id: string
  transactionId: string
  address: string
  type: string
  subject?: string | null
  summary: string
  createdAt: string
}

interface DashboardClientProps {
  userName: string
  todayNY: string
  formattedDateNY: string
  transactions: DashboardTransaction[]
  urgentItems: DashboardUrgentItem[]
  pendingTasksCount: number
  completedTasksCount: number
  recentLogs: DashboardRecentLog[]
  totalContacts: number
}

type DashboardTab = 'pipeline' | 'financials' | 'quality' | 'activity'

function diffDaysISO(targetYMD: string, baseYMD: string): number {
  const [ty, tm, td] = targetYMD.split('-').map(Number)
  const [by, bm, bd] = baseYMD.split('-').map(Number)
  const tUTC = Date.UTC(ty, tm - 1, td)
  const bUTC = Date.UTC(by, bm - 1, bd)
  return Math.round((tUTC - bUTC) / (1000 * 60 * 60 * 24))
}

function formatMoney(val: number, decimals = 0): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`
}

function formatShortDate(ymd?: string | null): string {
  if (!ymd) return 'TBD'
  const parts = ymd.split('-')
  if (parts.length !== 3) return ymd
  return `${parts[1]}/${parts[2]}/${parts[0]}`
}

export function DashboardClient({
  userName,
  todayNY,
  formattedDateNY,
  transactions,
  urgentItems: initialUrgentItems,
  pendingTasksCount,
  completedTasksCount,
  recentLogs,
  totalContacts,
}: DashboardClientProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<DashboardTab>('pipeline')
  const [urgentList, setUrgentList] = useState<DashboardUrgentItem[]>(initialUrgentItems)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [copiedReport, setCopiedReport] = useState(false)

  // Derived metrics (DRAFT / Borradores are strictly excluded from Active Pipeline & Financial KPIs)
  const draftDeals = transactions.filter((t) => t.status === 'DRAFT')
  const activeDeals = transactions.filter((t) => t.status === 'ACTIVE' || t.status === 'PENDING')
  const closedDeals = transactions.filter((t) => t.status === 'CLOSED')
  const cancelledDeals = transactions.filter((t) => t.status === 'CANCELLED')

  // Incomplete files: any DRAFT or any ACTIVE/PENDING missing Price, Closing Date, or TC Fee
  const incompleteDeals = transactions
    .filter((t) => t.status !== 'CLOSED' && t.status !== 'CANCELLED')
    .map((t) => ({
      tx: t,
      completeness: checkTransactionCompleteness(t),
    }))
    .filter((item) => item.tx.status === 'DRAFT' || !item.completeness.isComplete)

  // Non-destructive audit of existing possible duplicate properties
  const duplicateClusters = (() => {
    const groups = new Map<string, DashboardTransaction[]>()
    transactions
      .filter((t) => t.status !== 'CANCELLED')
      .forEach((t) => {
        const norm = normalizeAddress(t.property_address)
        const key = getAddressBaseWithoutSuffix(norm)
        if (!key || key.length < 4) return
        const arr = groups.get(key) || []
        arr.push(t)
        groups.set(key, arr)
      })
    return Array.from(groups.entries())
      .filter(([, list]) => list.length > 1)
      .map(([normKey, list]) => ({ normKey, list }))
  })()

  const activeVolume = activeDeals.reduce((acc, t) => acc + Number(t.price || 0), 0)
  const closedVolume = closedDeals.reduce((acc, t) => acc + Number(t.price || 0), 0)

  const pipelineCommission = activeDeals.reduce((acc, t) => acc + Number(t.commission_tc || 0), 0)
  const receivableCommission = closedDeals
    .filter((t) => t.tc_fee_status !== 'PAID')
    .reduce((acc, t) => acc + Number(t.commission_tc || 0), 0)
  const collectedCommission = closedDeals
    .filter((t) => t.tc_fee_status === 'PAID')
    .reduce((acc, t) => acc + Number(t.commission_tc || 0), 0)
  const activeEmdTotal = activeDeals.reduce((acc, t) => acc + Number(t.emd_amount || 0), 0)

  // Post-close retention opportunities (3d review, 30d referral, 365d anniversary)
  const postCloseOpportunities = closedDeals
    .filter((t) => Boolean(t.closing_date))
    .flatMap((t) => {
      const daysSinceClose = diffDaysISO(todayNY, t.closing_date!)
      const items: Array<{
        id: string
        tx: DashboardTransaction
        milestone: 'REVIEW_3D' | 'REFERRAL_30D' | 'ANNIVERSARY_365D'
        label: string
        daysSinceClose: number
      }> = []

      if (daysSinceClose >= 3 && !t.post_close_review_sent_at) {
        items.push({
          id: `${t.id}-review`,
          tx: t,
          milestone: 'REVIEW_3D',
          label: 'Pedir Reseña (+3 días)',
          daysSinceClose,
        })
      }
      if (daysSinceClose >= 30 && !t.post_close_referral_sent_at) {
        items.push({
          id: `${t.id}-referral`,
          tx: t,
          milestone: 'REFERRAL_30D',
          label: 'Pedir Referido (+30 días)',
          daysSinceClose,
        })
      }
      if (daysSinceClose >= 365 && !t.post_close_anniversary_sent_at) {
        items.push({
          id: `${t.id}-anniversary`,
          tx: t,
          milestone: 'ANNIVERSARY_365D',
          label: 'Aniversario de Casa (+1 año)',
          daysSinceClose,
        })
      }
      return items
    })

  const closingSoonDeals = activeDeals.filter((t) => {
    if (!t.closing_date) return false
    const days = diffDaysISO(t.closing_date, todayNY)
    return days >= 0 && days <= 7
  })

  // En Riesgo = vencidos (< 0) O que vencen en 48 horas o menos (<= 2 días) sin completar
  const atRiskClosings = activeDeals.filter((t) => {
    if (!t.closing_date) return false
    return diffDaysISO(t.closing_date, todayNY) <= 2
  })

  const atRiskTasksAndDates = urgentList.filter((i) => diffDaysISO(i.dueDate, todayNY) <= 2)
  const totalAtRiskCount = atRiskTasksAndDates.length + atRiskClosings.length

  const handleCopyWeeklyIncompleteReport = async () => {
    const lines = [
      `📋 *REPORTE SEMANAL DE EXPEDIENTES INCOMPLETOS — SmartClose TC*`,
      `Fecha: ${formattedDateNY}`,
      `Total incompletos / borradores: ${incompleteDeals.length}`,
      '',
      ...incompleteDeals.map(
        ({ tx, completeness }, i) =>
          `${i + 1}. *${tx.property_address}* (${tx.buyer_names || tx.seller_names || 'Sin cliente'}) [${tx.status === 'DRAFT' ? 'BORRADOR' : tx.status}]\n   ⚠️ Falta: ${completeness.missingFields.map((f) => f.split(' (')[0]).join(', ') || 'Activar expediente'}`
      ),
    ]
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopiedReport(true)
    setTimeout(() => setCopiedReport(false), 3000)
  }

  const handleDownloadIncompleteCsv = () => {
    const header = ['Propiedad', 'Cliente', 'Estado', 'Precio', 'Fecha Cierre', 'Tarifa TC', 'Campos Faltantes']
    const rows = incompleteDeals.map(({ tx, completeness }) => [
      `"${(tx.property_address || '').replace(/"/g, '""')}"`,
      `"${(tx.buyer_names || tx.seller_names || '').replace(/"/g, '""')}"`,
      tx.status,
      tx.price ?? '',
      tx.closing_date ?? '',
      tx.commission_tc ?? '',
      `"${completeness.missingFields.join('; ')}"`,
    ])
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `reporte-expedientes-incompletos-${todayNY}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const totalTasksTracked = pendingTasksCount + completedTasksCount
  const completionPct =
    totalTasksTracked > 0 ? Math.round((completedTasksCount / totalTasksTracked) * 100) : 0

  // Upcoming closings sorted chronologically
  const upcomingClosings = [...activeDeals]
    .sort((a, b) => {
      if (!a.closing_date && !b.closing_date) return 0
      if (!a.closing_date) return 1
      if (!b.closing_date) return -1
      return a.closing_date.localeCompare(b.closing_date)
    })
    .slice(0, 8)

  // Distributions for Financials & Portfolio tab
  const financingGroups = [
    { key: 'CONVENTIONAL', label: 'Conventional' },
    { key: 'FHA', label: 'FHA' },
    { key: 'VA', label: 'VA' },
    { key: 'CASH', label: 'Cash' },
    { key: 'OTHER', label: 'Other' },
  ]

  const sideGroups = [
    { key: 'BUYER', label: 'Buyer Side' },
    { key: 'LISTING', label: 'Listing (Seller)' },
    { key: 'DUAL', label: 'Dual Agency' },
  ]

  const handleQuickCloseDeal = async (tx: DashboardTransaction) => {
    if (!window.confirm(`¿Marcar "${tx.property_address}" como CLOSED (Cerrada)?`)) return
    setBusyId(tx.id)
    const res = await updateTransactionStatus(tx.id, 'CLOSED')
    setBusyId(null)
    if (res?.error) {
      alert(res.error)
    } else {
      router.refresh()
    }
  }

  const handleCompleteUrgentItem = async (item: DashboardUrgentItem) => {
    setBusyId(item.id)
    setUrgentList((prev) => prev.filter((x) => x.id !== item.id))
    if (item.kind === 'TASK') {
      await updateTaskStatus(item.rawId, item.transactionId, 'COMPLETED')
    } else {
      await completeTransactionDate(item.rawId, item.transactionId)
    }
    setBusyId(null)
    router.refresh()
  }

  const renderCountdownBadge = (closingDate?: string | null) => {
    if (!closingDate) {
      return (
        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-gray-100 text-gray-600">
          Sin fecha
        </span>
      )
    }
    const days = diffDaysISO(closingDate, todayNY)
    if (days < 0) {
      return (
        <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-red-50 text-red-700 border border-red-200/70">
          Vencido ({Math.abs(days)}d)
        </span>
      )
    }
    if (days === 0) {
      return (
        <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-brand-gold text-brand-black">
          Cierra Hoy
        </span>
      )
    }
    if (days <= 7) {
      return (
        <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200/70">
          En {days} {days === 1 ? 'día' : 'días'}
        </span>
      )
    }
    return (
      <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60">
        En {days}d
      </span>
    )
  }

  const renderLogIcon = (type: string) => {
    if (type.includes('Email')) return <Mail className="w-4 h-4 text-blue-600" />
    if (type === 'Call') return <Phone className="w-4 h-4 text-emerald-600" />
    if (type === 'SMS') return <MessageSquare className="w-4 h-4 text-teal-600" />
    return <FileText className="w-4 h-4 text-amber-600" />
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
            {formattedDateNY} · Eastern Time
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-brand-black tracking-tight mt-0.5">
            Hola{userName ? `, ${userName}` : ''} — Panel Ejecutivo
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Control general de cierres, comisiones TC, tareas críticas y actividad en tiempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/today"
            className="inline-flex items-center justify-center px-3.5 py-2 text-sm font-medium rounded-lg bg-white text-brand-black border border-gray-200 hover:bg-gray-50 transition-colors min-h-[42px]"
          >
            <Clock className="w-4 h-4 mr-1.5 text-brand-gold" />
            Prioridades Hoy
          </Link>
          <Link
            href="/dashboard/transactions/import"
            className="inline-flex items-center justify-center px-3.5 py-2 text-sm font-medium rounded-lg bg-white text-brand-black border border-gray-200 hover:bg-gray-50 transition-colors min-h-[42px]"
          >
            <Upload className="w-4 h-4 mr-1.5 text-gray-500" />
            Importar Excel
          </Link>
          <Link
            href="/dashboard/transactions/new"
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold rounded-lg bg-brand-gold text-brand-black hover:bg-gold-hover transition-colors shadow-xs min-h-[42px]"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Nueva Transacción
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <Link
          href="/dashboard/transactions?view=active"
          className="group bg-white rounded-xl p-4 border border-gray-200/80 hover:border-brand-gold/60 transition-all shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Activas
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-brand-gold">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-brand-black tracking-tight">{activeDeals.length}</p>
            <p className="text-xs text-gray-500 mt-0.5 truncate">
              Vol: <span className="font-medium text-gray-700">{formatMoney(activeVolume)}</span>
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard/transactions?view=closing-soon"
          className="group bg-white rounded-xl p-4 border border-gray-200/80 hover:border-brand-gold/60 transition-all shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Cierran en 7d
            </span>
            <div className="p-2 rounded-lg bg-yellow-50 text-yellow-700">
              <CalendarClock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-brand-black tracking-tight">
              {closingSoonDeals.length}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">Próximos 7 días</p>
          </div>
        </Link>

        <Link
          href="/dashboard/transactions?view=closed"
          className="group bg-white rounded-xl p-4 border border-gray-200/80 hover:border-blue-300 transition-all shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Cerradas
            </span>
            <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-brand-black tracking-tight">{closedDeals.length}</p>
            <p className="text-xs text-gray-500 mt-0.5 truncate">
              Vol: <span className="font-medium text-gray-700">{formatMoney(closedVolume)}</span>
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setActiveTab('financials')}
          className="text-left bg-white rounded-xl p-4 border border-gray-200/80 hover:border-emerald-300 transition-all shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Comisión TC
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-emerald-700 tracking-tight">
              {formatMoney(pipelineCommission)}
            </p>
            <p className="text-xs text-gray-500 mt-0.5 truncate">
              Por cobrar: <span className="font-medium text-amber-700">{formatMoney(receivableCommission)}</span> · Cobrada:{' '}
              <span className="font-medium text-emerald-700">{formatMoney(collectedCommission)}</span>
            </p>
          </div>
        </button>

        <Link
          href="/dashboard/today"
          className="group bg-white rounded-xl p-4 border border-gray-200/80 hover:border-red-300 transition-all shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              En Riesgo
            </span>
            <div className={`p-2 rounded-lg ${totalAtRiskCount > 0 ? 'bg-red-50 text-red-600' : 'bg-gray-50 text-gray-400'}`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className={`text-2xl font-bold tracking-tight ${totalAtRiskCount > 0 ? 'text-red-600' : 'text-brand-black'}`}>
              {totalAtRiskCount}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">Vencidos o ≤ 48h</p>
          </div>
        </Link>

        <Link
          href="/dashboard/today"
          className="group bg-white rounded-xl p-4 border border-gray-200/80 hover:border-brand-gold/60 transition-all shadow-2xs flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Tareas Activas
            </span>
            <div className="p-2 rounded-lg bg-gray-100 text-gray-700">
              <ListTodo className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-brand-black tracking-tight">{pendingTasksCount}</p>
            <p className="text-xs text-gray-500 mt-0.5">Avance global: {completionPct}%</p>
          </div>
        </Link>
      </div>

      {/* Modular Tab Selector */}
      <div className="border-b border-gray-200 flex space-x-1 overflow-x-auto hide-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('pipeline')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors min-h-[44px] ${
            activeTab === 'pipeline'
              ? 'border-brand-gold text-brand-black'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Pipeline y Próximos Cierres
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('financials')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors min-h-[44px] ${
            activeTab === 'financials'
              ? 'border-brand-gold text-brand-black'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Finanzas y Portafolio TC
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('quality')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors min-h-[44px] inline-flex items-center gap-2 ${
            activeTab === 'quality'
              ? 'border-brand-gold text-brand-black'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <span>Incompletos y Calidad de Datos</span>
          {(incompleteDeals.length > 0 || duplicateClusters.length > 0) && (
            <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-amber-100 text-amber-800">
              {incompleteDeals.length + duplicateClusters.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors min-h-[44px] ${
            activeTab === 'activity'
              ? 'border-brand-gold text-brand-black'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Actividad Reciente y Red
        </button>
      </div>

      {/* TAB 1: PIPELINE & UPCOMING CLOSINGS */}
      {activeTab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 cols: Upcoming Closings Table */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-brand-black">
                  Próximos Cierres (Active Pipeline)
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Expedientes activos ordenados por fecha de cierre más cercana.
                </p>
              </div>
              <Link
                href="/dashboard/transactions"
                className="text-xs font-semibold text-brand-gold hover:underline inline-flex items-center gap-1"
              >
                Ver todas <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {upcomingClosings.length === 0 ? (
              <div className="p-10 text-center text-gray-500">
                <Building2 className="w-10 h-10 mx-auto text-gray-300 mb-2" />
                <p className="text-sm font-medium text-brand-black">No hay transacciones activas</p>
                <p className="text-xs text-gray-400 mt-1">
                  Crea una nueva transacción o importa tu Excel para ver tu pipeline aquí.
                </p>
                <Link
                  href="/dashboard/transactions/new"
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-brand-gold text-brand-black text-xs font-semibold rounded-lg hover:bg-gold-hover"
                >
                  <Plus className="w-4 h-4" /> Crear Transacción
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/70 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-100">
                    <tr>
                      <th className="px-5 py-3">Propiedad / Cliente</th>
                      <th className="px-4 py-3">Cierre</th>
                      <th className="px-4 py-3">Precio / TC</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {upcomingClosings.map((tx) => (
                      <tr key={tx.id} className="hover:bg-gray-50/60 transition-colors">
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/dashboard/transactions/${tx.id}`}
                            className="font-semibold text-brand-black hover:text-brand-gold transition-colors block"
                          >
                            {tx.property_address}
                          </Link>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-gray-500">
                            <span>{tx.buyer_names || tx.seller_names || 'Sin cliente'}</span>
                            {tx.financing_type && (
                              <span className="px-1.5 py-0.2 bg-gray-100 text-gray-600 rounded text-[10px] font-semibold">
                                {tx.financing_type}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-xs font-medium text-gray-800 mb-1">
                            {formatShortDate(tx.closing_date)}
                          </div>
                          {renderCountdownBadge(tx.closing_date)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-sm font-semibold text-gray-900">
                            {tx.price ? formatMoney(Number(tx.price)) : '—'}
                          </div>
                          <div className="text-xs text-emerald-700 font-medium">
                            TC: {tx.commission_tc ? formatMoney(Number(tx.commission_tc)) : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === tx.id}
                              onClick={() => handleQuickCloseDeal(tx)}
                              title="Marcar como Closed"
                              className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/70 rounded-md transition-colors disabled:opacity-50"
                            >
                              Cerrar
                            </button>
                            <Link
                              href={`/dashboard/transactions/${tx.id}`}
                              className="px-2.5 py-1 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md transition-colors"
                            >
                              Abrir
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right 1 col: Urgent Deadlines & Tasks */}
          <div className="bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-brand-black">
                  Atención Inmediata
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Tareas y fechas críticas vencidas o próximas.
                </p>
              </div>
              <Link
                href="/dashboard/today"
                className="text-xs font-semibold text-brand-gold hover:underline"
              >
                Ir a Today →
              </Link>
            </div>

            {urgentList.length === 0 ? (
              <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mb-2" />
                <p className="text-sm font-semibold text-brand-black">¡Todo al día!</p>
                <p className="text-xs text-gray-500 mt-1">
                  No tienes tareas ni contingencias vencidas o para los próximos 7 días.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {urgentList.slice(0, 7).map((item) => {
                  const days = diffDaysISO(item.dueDate, todayNY)
                  const isOverdue = days < 0
                  const isToday = days === 0
                  return (
                    <li
                      key={item.id}
                      className="p-4 hover:bg-gray-50/70 transition-colors flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                              isOverdue
                                ? 'bg-red-100 text-red-700'
                                : isToday
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-gray-100 text-gray-700'
                            }`}
                          >
                            {isOverdue
                              ? `Vencido ${Math.abs(days)}d`
                              : isToday
                              ? 'Vence Hoy'
                              : `En ${days}d`}
                          </span>
                          <span className="text-[11px] text-gray-400 truncate">
                            {formatShortDate(item.dueDate)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-brand-black mt-1 truncate">
                          {item.title}
                        </p>
                        <Link
                          href={`/dashboard/transactions/${item.transactionId}`}
                          className="text-xs text-gray-500 hover:text-brand-gold truncate block mt-0.5"
                        >
                          {item.address}
                        </Link>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleCompleteUrgentItem(item)}
                        title="Marcar como completado"
                        className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors shrink-0"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FINANCIALS & PORTFOLIO BREAKDOWN */}
      {activeTab === 'financials' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
                <span>Comisión TC en Proceso</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-brand-black mt-2">
                {formatMoney(pipelineCommission, 2)}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                En {activeDeals.length} expedientes activos/pendientes
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
                <span>Por Cobrar (Cerradas)</span>
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold text-amber-700 mt-2">
                {formatMoney(receivableCommission, 2)}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Facturadas o pendientes de cobro
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
                <span>Realmente Cobrada (Paid)</span>
                <DollarSign className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-emerald-700 mt-2">
                {formatMoney(collectedCommission, 2)}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Dinero ya ingresado de cierres pagados
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
                <span>EMD Total en Custodia</span>
                <Briefcase className="w-4 h-4 text-brand-gold" />
              </div>
              <p className="text-2xl font-bold text-brand-black mt-2">
                {formatMoney(activeEmdTotal)}
              </p>
              <p className="text-xs text-gray-500 mt-1">Earnest Money en contratos activos</p>
            </div>
          </div>

          {/* TC Billing & Collection Table for Closed Deals */}
          <div className="bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-brand-black">
                  Facturación y Cobro de Tarifa TC ({closedDeals.length} cierres)
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Controla quién paga (Title o Agent), marca los cobros recibidos y envía recordatorios si han pasado 7+ días sin pago.
                </p>
              </div>
            </div>

            {closedDeals.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">
                Cuando marques un expediente como <strong>Closed</strong>, aparecerá aquí con su factura lista para seguimiento de cobro.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/80 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-100">
                    <tr>
                      <th className="px-5 py-3">Propiedad / Cierre</th>
                      <th className="px-4 py-3">Tarifa TC</th>
                      <th className="px-4 py-3">Paga</th>
                      <th className="px-4 py-3">Estado Cobro</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {closedDeals.map((tx) => {
                      const feeStatus = tx.tc_fee_status || 'PENDING_INVOICE'
                      const daysSinceInvoiced = tx.tc_fee_invoiced_at
                        ? diffDaysISO(todayNY, tx.tc_fee_invoiced_at.slice(0, 10))
                        : tx.closing_date
                        ? diffDaysISO(todayNY, tx.closing_date)
                        : 0
                      const needsReminder = feeStatus !== 'PAID' && daysSinceInvoiced >= 7

                      return (
                        <tr key={tx.id} className="hover:bg-gray-50/60">
                          <td className="px-5 py-3">
                            <Link href={`/dashboard/transactions/${tx.id}`} className="font-semibold text-brand-black hover:text-brand-gold block">
                              {tx.property_address}
                            </Link>
                            <span className="text-xs text-gray-500">Cerrada: {formatShortDate(tx.closing_date)}</span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-brand-black">
                            {tx.commission_tc ? formatMoney(Number(tx.commission_tc), 2) : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={tx.tc_fee_payer || 'TITLE'}
                              onChange={async (e) => {
                                await updateTCBilling(tx.id, {
                                  tc_fee_payer: e.target.value as 'TITLE' | 'AGENT' | 'BUYER' | 'SELLER',
                                })
                                router.refresh()
                              }}
                              className="text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                            >
                              <option value="TITLE">Title Co</option>
                              <option value="AGENT">Agent</option>
                              <option value="BUYER">Buyer</option>
                              <option value="SELLER">Seller</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            {feeStatus === 'PAID' ? (
                              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800">
                                Pagada
                              </span>
                            ) : feeStatus === 'INVOICED' ? (
                              <div className="flex flex-col gap-1">
                                <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-blue-100 text-blue-800 w-fit">
                                  Facturada
                                </span>
                                {needsReminder && (
                                  <span className="text-[11px] text-red-600 font-semibold">
                                    ⚠️ +{daysSinceInvoiced}d sin cobro
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-800">
                                Pendiente Facturar
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {feeStatus !== 'PAID' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyId === `bill-${tx.id}`}
                                    onClick={async () => {
                                      setBusyId(`bill-${tx.id}`)
                                      await updateTCBilling(tx.id, {
                                        tc_fee_status: 'INVOICED',
                                        generateReminderDraft: true,
                                      })
                                      setBusyId(null)
                                      router.refresh()
                                    }}
                                    className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md"
                                    title="Generar borrador de factura / recordatorio (+7 días)"
                                  >
                                    {needsReminder ? 'Recordatorio 7d' : 'Facturar'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === `paid-${tx.id}`}
                                    onClick={async () => {
                                      setBusyId(`paid-${tx.id}`)
                                      await updateTCBilling(tx.id, { tc_fee_status: 'PAID' })
                                      setBusyId(null)
                                      router.refresh()
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                                  >
                                    Marcar Pagada
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* By Financing */}
            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs space-y-4">
              <h3 className="text-sm font-bold text-brand-black uppercase tracking-wider">
                Por Tipo de Financiamiento
              </h3>
              <div className="space-y-3">
                {financingGroups.map((g) => {
                  const count = transactions.filter((t) => t.financing_type === g.key).length
                  const pct =
                    transactions.length > 0 ? Math.round((count / transactions.length) * 100) : 0
                  return (
                    <div key={g.key}>
                      <div className="flex justify-between text-xs font-medium mb-1">
                        <span className="text-gray-700">{g.label}</span>
                        <span className="text-gray-500">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand-gold rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* By Transaction Side */}
            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs space-y-4">
              <h3 className="text-sm font-bold text-brand-black uppercase tracking-wider">
                Por Lado de Representación
              </h3>
              <div className="space-y-3">
                {sideGroups.map((g) => {
                  const count = transactions.filter((t) => t.transaction_side === g.key).length
                  const pct =
                    transactions.length > 0 ? Math.round((count / transactions.length) * 100) : 0
                  return (
                    <div key={g.key}>
                      <div className="flex justify-between text-xs font-medium mb-1">
                        <span className="text-gray-700">{g.label}</span>
                        <span className="text-gray-500">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand-black rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* By Status */}
            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs space-y-4">
              <h3 className="text-sm font-bold text-brand-black uppercase tracking-wider">
                Estado General de Expedientes
              </h3>
              <div className="space-y-3">
                {[
                  { label: 'Active / Pending', count: activeDeals.length, color: 'bg-emerald-500' },
                  { label: 'Draft (Borrador)', count: draftDeals.length, color: 'bg-amber-400' },
                  { label: 'Closed', count: closedDeals.length, color: 'bg-blue-600' },
                  { label: 'Cancelled', count: cancelledDeals.length, color: 'bg-gray-400' },
                ].map((s) => {
                  const pct =
                    transactions.length > 0
                      ? Math.round((s.count / transactions.length) * 100)
                      : 0
                  return (
                    <div key={s.label}>
                      <div className="flex justify-between text-xs font-medium mb-1">
                        <span className="text-gray-700">{s.label}</span>
                        <span className="text-gray-500">
                          {s.count} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${s.color} rounded-full transition-all`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2.5: DATA QUALITY & WEEKLY INCOMPLETE FILES REPORT */}
      {activeTab === 'quality' && (
        <div className="space-y-6">
          {/* Possible Duplicate Clusters Alert (Non-destructive) */}
          {duplicateClusters.length > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-amber-900">
                    Revisión de Posibles Expedientes Duplicados ({duplicateClusters.length})
                  </h3>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Detectamos expedientes que comparten la misma dirección normalizada. Ningún dato fue modificado automáticamente; revísalos y archiva el que no corresponda.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {duplicateClusters.map((cluster) => (
                  <div
                    key={cluster.normKey}
                    className="bg-white rounded-lg border border-amber-200 p-3.5 space-y-2"
                  >
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                      Dirección Normalizada: {cluster.normKey}
                    </p>
                    <ul className="divide-y divide-gray-100 text-xs">
                      {cluster.list.map((tx) => (
                        <li key={tx.id} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <Link
                              href={`/dashboard/transactions/${tx.id}`}
                              className="font-semibold text-brand-black hover:text-brand-gold truncate block"
                            >
                              {tx.property_address}
                            </Link>
                            <span className="text-gray-500">
                              {tx.buyer_names || tx.seller_names || 'Sin cliente'} · Cierre:{' '}
                              {formatShortDate(tx.closing_date)}
                            </span>
                          </div>
                          <Link
                            href={`/dashboard/transactions/${tx.id}`}
                            className="px-2.5 py-1 bg-gray-100 hover:bg-gray-200 rounded font-medium text-gray-700 shrink-0"
                          >
                            Revisar
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Weekly Incomplete Files Report */}
          <div className="bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-brand-black">
                  Reporte Semanal de Expedientes Incompletos y Borradores ({incompleteDeals.length})
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Expedientes que requieren Precio de compra, Fecha de cierre o Tarifa TC para estar 100% completos. Los Borradores (DRAFT) no afectan las métricas financieras.
                </p>
              </div>
              {incompleteDeals.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyWeeklyIncompleteReport}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 hover:bg-gray-200 text-brand-black transition-colors"
                  >
                    {copiedReport ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copiar para WhatsApp / Email
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadIncompleteCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand-gold hover:bg-gold-hover text-brand-black transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Exportar CSV
                  </button>
                </div>
              )}
            </div>

            {incompleteDeals.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-brand-black">
                  ¡Todos tus expedientes tienen datos completos!
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Ningún expediente activo o en borrador carece de precio, fecha de cierre o tarifa TC.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/80 text-[11px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-100">
                    <tr>
                      <th className="px-5 py-3">Propiedad / Cliente</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3">Datos Faltantes</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {incompleteDeals.map(({ tx, completeness }) => (
                      <tr key={tx.id} className="hover:bg-gray-50/60 transition-colors">
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/dashboard/transactions/${tx.id}`}
                            className="font-semibold text-brand-black hover:text-brand-gold block"
                          >
                            {tx.property_address}
                          </Link>
                          <span className="text-xs text-gray-500">
                            {tx.buyer_names || tx.seller_names || 'Sin cliente'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              tx.status === 'DRAFT'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-green-100 text-green-800'
                            }`}
                          >
                            {tx.status === 'DRAFT' ? 'BORRADOR' : tx.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1.5">
                            {completeness.missingFields.length > 0 ? (
                              completeness.missingFields.map((field) => (
                                <span
                                  key={field}
                                  className="px-2 py-0.5 text-xs font-medium bg-red-50 text-red-700 border border-red-200/70 rounded"
                                >
                                  {field.split(' (')[0]}
                                </span>
                              ))
                            ) : (
                              <span className="px-2 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded">
                                Listo para Activar
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <Link
                            href={`/dashboard/transactions/${tx.id}/edit`}
                            className="px-3 py-1.5 text-xs font-semibold bg-brand-black text-white hover:bg-gray-800 rounded-md transition-colors inline-block"
                          >
                            Completar Datos
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: RECENT ACTIVITY & NETWORK */}
      {activeTab === 'activity' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-brand-black">
                Últimas Comunicaciones y Notas Registradas
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Historial reciente de correos, llamadas y notas en tus transacciones.
              </p>
            </div>

            {recentLogs.length === 0 ? (
              <div className="p-10 text-center text-gray-500 text-sm">
                Aún no hay comunicaciones registradas. Entra a cualquier transacción → pestaña{' '}
                <strong>Communication</strong> para registrar correos o llamadas.
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {recentLogs.map((log) => (
                  <li key={log.id} className="p-4 hover:bg-gray-50/70 transition-colors">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-gray-50 border border-gray-200/60 mt-0.5">
                        {renderLogIcon(log.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/dashboard/transactions/${log.transactionId}/communication`}
                            className="text-sm font-semibold text-brand-black hover:text-brand-gold truncate"
                          >
                            {log.type}
                            {log.subject ? ` · ${log.subject}` : ''}
                          </Link>
                          <span className="text-[11px] text-gray-400 shrink-0">
                            {new Date(log.createdAt).toLocaleDateString('en-US', {
                              timeZone: 'America/New_York',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        </div>
                        <p className="text-xs text-brand-gold font-medium mt-0.5 truncate">
                          {log.address}
                        </p>
                        <p className="text-xs text-gray-600 mt-1 line-clamp-2">{log.summary}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-4">
            {/* Post-Close Retention Engine (3d / 30d / 365d) */}
            <div className="bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-brand-black">
                    Seguimiento Post-Cierre ({postCloseOpportunities.length})
                  </h3>
                  <p className="text-[11px] text-gray-500">Reseñas 3d · Referidos 30d · Aniversarios 365d</p>
                </div>
              </div>
              {postCloseOpportunities.length === 0 ? (
                <div className="p-5 text-xs text-gray-500 text-center">
                  No hay seguimientos post-cierre pendientes por ahora.
                </div>
              ) : (
                <ul className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
                  {postCloseOpportunities.map((item) => (
                    <li key={item.id} className="p-4 hover:bg-gray-50/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                          {item.label}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          Hace {item.daysSinceClose}d
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-brand-black truncate">
                        {item.tx.property_address} · {item.tx.buyer_names || 'Cliente'}
                      </p>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={async () => {
                          setBusyId(item.id)
                          await markPostCloseMilestone(item.tx.id, item.milestone)
                          setBusyId(null)
                          router.refresh()
                        }}
                        className="w-full py-1.5 text-xs font-semibold bg-brand-black text-white hover:bg-gray-800 rounded-md transition-colors disabled:opacity-50"
                      >
                        Generar Borrador de Seguimiento
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Directorio de Contactos
                </p>
                <p className="text-2xl font-bold text-brand-black mt-1">{totalContacts}</p>
                <p className="text-xs text-gray-500 mt-0.5">Realtors, Lenders, Title & Clientes</p>
              </div>
              <Link
                href="/dashboard/contacts"
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-brand-black text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors"
              >
                <Users className="w-4 h-4" /> Ver Agenda
              </Link>
            </div>

            <div className="bg-white rounded-xl border border-gray-200/80 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100">
                <h3 className="text-sm font-bold text-brand-black">
                  Últimos Expedientes Creados
                </h3>
              </div>
              {transactions.length === 0 ? (
                <div className="p-6 text-xs text-gray-500 text-center">
                  Sin expedientes registrados.
                </div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {[...transactions]
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))
                    .slice(0, 5)
                    .map((tx) => (
                      <li key={tx.id} className="px-5 py-3 hover:bg-gray-50/70 transition-colors">
                        <Link
                          href={`/dashboard/transactions/${tx.id}`}
                          className="text-sm font-semibold text-brand-black hover:text-brand-gold block truncate"
                        >
                          {tx.property_address}
                        </Link>
                        <div className="flex items-center justify-between text-xs text-gray-500 mt-0.5">
                          <span className="truncate">
                            {tx.buyer_names || tx.seller_names || 'Sin cliente'}
                          </span>
                          <span className="font-semibold text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                            {tx.status}
                          </span>
                        </div>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

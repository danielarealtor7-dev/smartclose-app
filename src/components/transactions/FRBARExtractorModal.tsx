'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  FileText,
  UploadCloud,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Calendar,
  ListTodo,
  X,
} from 'lucide-react'
import {
  analyzeContractText,
  recalculateFRBARScheduleAction,
  applyConfirmedContractSchedule,
} from '@/app/actions/contracts'
import type {
  ExtractedDateSuggestion,
  ExtractedTaskSuggestion,
} from '@/utils/frbar-parser'

interface FRBARExtractorModalProps {
  isOpen: boolean
  onClose: () => void
  transactionId: string
  propertyAddress: string
  defaultEffectiveDate?: string | null
  defaultClosingDate?: string | null
  defaultFinancingType?: string | null
  onApplied?: () => void
}

async function extractTextFromPDF(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`

  const buffer = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: buffer }).promise
  const pages: string[] = []

  const maxPages = Math.min(doc.numPages, 25)
  for (let i = 1; i <= maxPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    const strings = content.items
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((item: any) => (typeof item.str === 'string' ? item.str : ''))
      .join(' ')
    pages.push(strings)
  }

  return pages.join('\n')
}

export function FRBARExtractorModal({
  isOpen,
  onClose,
  transactionId,
  propertyAddress,
  defaultEffectiveDate,
  defaultClosingDate,
  defaultFinancingType,
  onApplied,
}: FRBARExtractorModalProps) {
  const router = useRouter()
  const [step, setStep] = useState<'input' | 'review'>('input')
  const [rawText, setRawText] = useState('')
  const [pdfName, setPdfName] = useState<string | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Editable parameters for human confirmation
  const [effectiveDate, setEffectiveDate] = useState(defaultEffectiveDate || '')
  const [closingDate, setClosingDate] = useState(defaultClosingDate || '')
  const [escrowDays, setEscrowDays] = useState(3)
  const [inspectionDays, setInspectionDays] = useState(15)
  const [loanApprovalDays, setLoanApprovalDays] = useState(30)
  const [financingType, setFinancingType] = useState<'CONVENTIONAL' | 'FHA' | 'VA' | 'CASH' | 'OTHER'>(
    (defaultFinancingType as 'CONVENTIONAL' | 'FHA' | 'VA' | 'CASH' | 'OTHER') || 'CONVENTIONAL'
  )
  const [price, setPrice] = useState<number | undefined>(undefined)
  const [emdAmount, setEmdAmount] = useState<number | undefined>(undefined)
  const [dates, setDates] = useState<ExtractedDateSuggestion[]>([])
  const [tasks, setTasks] = useState<ExtractedTaskSuggestion[]>([])
  const [selectedTaskIndices, setSelectedTaskIndices] = useState<Set<number>>(new Set())
  const [generateWelcomeDraft, setGenerateWelcomeDraft] = useState(true)

  if (!isOpen) return null

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setPdfName(file.name)
    setIsAnalyzing(true)
    try {
      const text = await extractTextFromPDF(file)
      if (!text.trim()) {
        setError(
          'No se pudo leer texto del PDF (puede ser un PDF escaneado como imagen). Puedes pegar el texto o calcular los plazos abajo.'
        )
        setIsAnalyzing(false)
        return
      }
      setRawText(text)
      await runAnalysis(text)
    } catch (err) {
      console.error('PDF extract error:', err)
      setError('Error al leer el archivo PDF. Intenta pegar el texto o usar el cálculo rápido FR/BAR.')
      setIsAnalyzing(false)
    }
  }

  const runAnalysis = async (textToParse: string) => {
    setIsAnalyzing(true)
    setError(null)
    const res = await analyzeContractText(textToParse)
    setIsAnalyzing(false)

    if (res.error || !res.data) {
      setError(res.error || 'No se pudo analizar el contrato.')
      return
    }

    const d = res.data
    setEffectiveDate(d.effectiveDate || defaultEffectiveDate || '')
    setClosingDate(d.closingDate || defaultClosingDate || '')
    setEscrowDays(d.escrowDays)
    setInspectionDays(d.inspectionDays)
    setLoanApprovalDays(d.loanApprovalDays)
    setFinancingType(d.financingType || 'CONVENTIONAL')
    setPrice(d.price)
    setEmdAmount(d.emdAmount)
    setDates(d.dates)
    setTasks(d.tasks)
    setSelectedTaskIndices(new Set(d.tasks.map((_, i) => i)))
    setStep('review')
  }

  const handleManualCalculate = async () => {
    if (!effectiveDate) {
      setError('Ingresa el Effective Date para calcular las fechas FR/BAR.')
      return
    }
    setIsAnalyzing(true)
    setError(null)
    const schedule = await recalculateFRBARScheduleAction({
      effectiveDate,
      closingDate: closingDate || undefined,
      escrowDays,
      inspectionDays,
      loanApprovalDays,
      financingType,
    })
    setIsAnalyzing(false)
    setDates(schedule.dates)
    setTasks(schedule.tasks)
    setSelectedTaskIndices(new Set(schedule.tasks.map((_, i) => i)))
    setStep('review')
  }

  const handleRecalculateInReview = async () => {
    if (!effectiveDate) return
    const schedule = await recalculateFRBARScheduleAction({
      effectiveDate,
      closingDate: closingDate || undefined,
      escrowDays,
      inspectionDays,
      loanApprovalDays,
      financingType,
    })
    setDates(schedule.dates)
    setTasks(schedule.tasks)
    setSelectedTaskIndices(new Set(schedule.tasks.map((_, i) => i)))
  }

  const handleUpdateDateValue = (index: number, newDueDate: string) => {
    setDates((prev) => prev.map((d, i) => (i === index ? { ...d, dueDate: newDueDate } : d)))
  }

  const toggleTask = (index: number) => {
    const next = new Set(selectedTaskIndices)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setSelectedTaskIndices(next)
  }

  const handleConfirmApply = async () => {
    setIsSaving(true)
    setError(null)

    const inspectionItem = dates.find((d) => d.key === 'INSPECTION')
    const closingItem = dates.find((d) => d.key === 'CLOSING')
    const effectiveItem = dates.find((d) => d.key === 'EFFECTIVE_DATE')

    const confirmedTasks = tasks.filter((_, i) => selectedTaskIndices.has(i))

    const res = await applyConfirmedContractSchedule(transactionId, {
      effectiveDate: effectiveItem?.dueDate || effectiveDate || undefined,
      closingDate: closingItem?.dueDate || closingDate || undefined,
      inspectionDeadline: inspectionItem?.dueDate || undefined,
      price,
      emdAmount,
      dates,
      tasks: confirmedTasks,
      generateWelcomeDraft,
    })

    setIsSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }

    if (onApplied) onApplied()
    router.refresh()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden border border-gray-200 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold text-brand-black flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-brand-gold" />
              Extractor de Fechas y Tareas FR/BAR (Florida)
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {propertyAddress} · Regla Standard F (fines de semana y feriados federales de EE. UU.)
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === 'input' && (
            <div className="space-y-6">
              {/* Option A: PDF Upload */}
              <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:bg-gray-50 transition-colors relative">
                <UploadCloud className="w-10 h-10 text-brand-gold mx-auto mb-2" />
                <p className="text-sm font-semibold text-brand-black">
                  Sube el Contrato Ejecutado (PDF)
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {pdfName
                    ? `Archivo cargado: ${pdfName}`
                    : 'Extraemos Effective Date, Escrow, Inspection, Loan Approval y Closing Date para tu confirmación.'}
                </p>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                {isAnalyzing && (
                  <div className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-brand-gold">
                    <Loader2 className="w-4 h-4 animate-spin" /> Analizando PDF del contrato...
                  </div>
                )}
              </div>

              {/* Option B: Paste text */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                  O pega el texto del contrato / resumen de términos
                </label>
                <textarea
                  rows={3}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Ej: Effective Date: 10/02/2026, Initial deposit $10,000 within 3 days, Inspection Period 10 days, Closing Date: 11/16/2026..."
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
                />
                {rawText.trim() && (
                  <button
                    type="button"
                    onClick={() => runAnalysis(rawText)}
                    disabled={isAnalyzing}
                    className="mt-2 px-4 py-1.5 bg-brand-black text-white text-xs font-semibold rounded-md hover:bg-gray-800"
                  >
                    Analizar Texto Pegado
                  </button>
                )}
              </div>

              {/* Option C: Direct FR/BAR Calculator */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-brand-gold" />
                  O ingresa las fechas y días del contrato manualmente
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Effective Date *</label>
                    <input
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Closing Date</label>
                    <input
                      type="date"
                      value={closingDate}
                      onChange={(e) => setClosingDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Financing</label>
                    <select
                      value={financingType}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      onChange={(e) => setFinancingType(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                    >
                      <option value="CONVENTIONAL">Conventional</option>
                      <option value="FHA">FHA</option>
                      <option value="VA">VA</option>
                      <option value="CASH">Cash</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Escrow (días)</label>
                    <input
                      type="number"
                      min={1}
                      value={escrowDays}
                      onChange={(e) => setEscrowDays(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Inspection (días)</label>
                    <input
                      type="number"
                      min={1}
                      value={inspectionDays}
                      onChange={(e) => setInspectionDays(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Loan Approval (días)</label>
                    <input
                      type="number"
                      min={1}
                      value={loanApprovalDays}
                      onChange={(e) => setLoanApprovalDays(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-md bg-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleManualCalculate}
                    disabled={isAnalyzing}
                    className="px-4 py-2 bg-brand-gold text-brand-black text-xs font-semibold rounded-lg hover:bg-gold-hover"
                  >
                    Calcular Fechas y Tareas FR/BAR
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-5">
              {/* Human Confirmation Notice */}
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Revisión y Confirmación Humana Obligatoria</p>
                  <p className="mt-0.5">
                    Verifica que cada fecha coincida con el contrato ejecutado y sus adendas antes de guardar. Las fechas que caen en fin de semana o feriado nacional de EE. UU. se ajustaron al siguiente día hábil (Standard F).
                  </p>
                </div>
              </div>

              {/* Base Parameters Bar */}
              <div className="bg-gray-50 p-3.5 rounded-lg border border-gray-200 grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Effective Date</label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full px-2 py-1 text-xs border border-gray-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Escrow (d)</label>
                  <input
                    type="number"
                    value={escrowDays}
                    onChange={(e) => setEscrowDays(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs border border-gray-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Inspection (d)</label>
                  <input
                    type="number"
                    value={inspectionDays}
                    onChange={(e) => setInspectionDays(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs border border-gray-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Loan (d)</label>
                  <input
                    type="number"
                    value={loanApprovalDays}
                    onChange={(e) => setLoanApprovalDays(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs border border-gray-300 rounded bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleRecalculateInReview}
                  className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-100 rounded text-xs font-semibold text-brand-black"
                >
                  Recalcular
                </button>
              </div>

              {/* Dates Confirmation Table */}
              <div>
                <h3 className="text-sm font-bold text-brand-black mb-2 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-brand-gold" />
                  1. Fechas Críticas Sugeridas ({dates.length})
                </h3>
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100">
                  {dates.map((d, idx) => (
                    <div key={d.key} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-brand-black">{d.name}</p>
                        <p className="text-[11px] text-gray-500">{d.clauseSource}</p>
                        {d.adjusted && d.adjustmentReason && (
                          <p className="text-[11px] text-amber-700 font-medium mt-0.5">
                            ⚠️ {d.adjustmentReason}
                          </p>
                        )}
                      </div>
                      <input
                        type="date"
                        value={d.dueDate}
                        onChange={(e) => handleUpdateDateValue(idx, e.target.value)}
                        className="px-2.5 py-1.5 text-xs font-medium border border-gray-300 rounded-md bg-white shrink-0"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Tasks Confirmation List */}
              <div>
                <h3 className="text-sm font-bold text-brand-black mb-2 flex items-center gap-1.5">
                  <ListTodo className="w-4 h-4 text-brand-gold" />
                  2. Tareas Operativas a Crear ({selectedTaskIndices.size} de {tasks.length})
                </h3>
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-56 overflow-y-auto">
                  {tasks.map((t, idx) => (
                    <label
                      key={`${t.title}-${idx}`}
                      className="p-3 flex items-start gap-3 hover:bg-gray-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTaskIndices.has(idx)}
                        onChange={() => toggleTask(idx)}
                        className="mt-1"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-brand-black">{t.title}</p>
                        <p className="text-[11px] text-gray-500">{t.description}</p>
                      </div>
                      <span className="text-xs font-mono text-gray-600 shrink-0">{t.dueDate}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Draft Option */}
              <label className="flex items-center gap-2 text-xs text-gray-700 bg-blue-50/60 border border-blue-200/70 p-3 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={generateWelcomeDraft}
                  onChange={(e) => setGenerateWelcomeDraft(e.target.checked)}
                />
                <span>
                  <FileText className="w-3.5 h-3.5 inline mr-1 text-blue-600" />
                  Generar borrador inicial <strong>&quot;Under Contract &amp; Key Dates&quot;</strong> en Communication (solo borrador, nunca se envía solo).
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-between items-center shrink-0">
          {step === 'review' ? (
            <button
              type="button"
              onClick={() => setStep('input')}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 font-medium"
            >
              ← Volver
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Cancelar
            </button>
            {step === 'review' && (
              <button
                type="button"
                onClick={handleConfirmApply}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-brand-gold text-brand-black rounded-lg hover:bg-gold-hover disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Guardando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> Confirmar y Aplicar Fechas + Tareas
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

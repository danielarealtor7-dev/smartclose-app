/* eslint-disable */
'use client'

import { useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { TransactionSchema, Transaction } from '@/types'
import type { z } from 'zod'
import { createTransaction, updateTransaction } from '@/app/dashboard/transactions/actions'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { TasksDiffModal } from './TasksDiffModal'
import { diffTransactionTasks, applyTransactionTasksDiff, generateTransactionTasks } from '@/app/actions/tasks'
import { analyzeContractText } from '@/app/actions/contracts'
import { ChevronDown, ChevronUp, AlertTriangle, Sparkles, UploadCloud, Loader2 } from 'lucide-react'
import { ContactSelector } from './ContactSelector'

interface TransactionFormProps {
  initialData?: Transaction
}

function Accordion({ title, children, defaultOpen = false }: { title: string, children: React.ReactNode, defaultOpen?: boolean }) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  
  return (
    <div className="border border-gray-200 rounded-md overflow-hidden bg-white mb-4">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex justify-between items-center px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-gold min-h-[44px]"
      >
        <span className="font-semibold text-brand-black">{title}</span>
        {isOpen ? <ChevronUp className="h-5 w-5 text-gray-500" /> : <ChevronDown className="h-5 w-5 text-gray-500" />}
      </button>
      {isOpen && <div className="p-4 border-t border-gray-200 space-y-4">{children}</div>}
    </div>
  )
}

export function TransactionForm({ initialData }: TransactionFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [duplicateMatchId, setDuplicateMatchId] = useState<string | null>(null)
  const [lastSubmittedData, setLastSubmittedData] = useState<any>(null)
  const [diffModalOpen, setDiffModalOpen] = useState(false)
  const [taskDiff, setTaskDiff] = useState<any>(null)
  const [pendingData, setPendingData] = useState<any>(null)
  const [isApplyingDiff, setIsApplyingDiff] = useState(false)
  const [isParsingPdf, setIsParsingPdf] = useState(false)
  const [pdfMessage, setPdfMessage] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(TransactionSchema),
    defaultValues: initialData || {
      property_type: 'SINGLE_FAMILY',
      transaction_side: 'BUYER',
      financing_type: 'CONVENTIONAL',
      status: 'ACTIVE',
      is_archived: false,
    }
  })

  const executeSave = async (data: any, addedTasks?: any[], removedTaskIds?: string[], forceDuplicate = false) => {
    setIsSubmitting(true)
    setError(null)
    setDuplicateMatchId(null)
    setLastSubmittedData(data)
    try {
      const payload = forceDuplicate ? { ...data, ignoreDuplicateWarning: true } : data
      const response: any = initialData?.id 
        ? await updateTransaction(initialData.id, payload)
        : await createTransaction(payload)
        
      if (response.error) {
        setError(response.error)
        if (response.duplicateWarning && response.matchedTransactionId) {
          setDuplicateMatchId(response.matchedTransactionId)
        }
        setIsSubmitting(false)
        return
      }

      if (initialData?.id && addedTasks && removedTaskIds) {
        await applyTransactionTasksDiff(initialData.id, addedTasks, removedTaskIds)
      } else if (!initialData?.id && response.data?.id) {
        try {
          const initialTasks = await generateTransactionTasks(
            response.data.id,
            data.transaction_side,
            data.property_type,
            data.financing_type
          )
          if (initialTasks.length > 0) {
            await applyTransactionTasksDiff(response.data.id, initialTasks, [])
          }
        } catch (err) {
          console.error('Error generating initial tasks:', err)
        }
      }

      router.push(`/dashboard/transactions/${response.data.id}`)
    } catch {
      setError('An unexpected error occurred.')
      setIsSubmitting(false)
    }
  }

  const onSubmit = async (data: z.infer<typeof TransactionSchema>) => {
    if (!initialData?.id) {
      // Creating new, just save it (Task generation will be a separate hook or action later, 
      // but for this phase we focus on the edit diff rule).
      return executeSave(data)
    }

    const sideChanged = initialData.transaction_side !== data.transaction_side
    const propChanged = initialData.property_type !== data.property_type
    const finChanged = initialData.financing_type !== data.financing_type

    if (sideChanged || propChanged || finChanged) {
      setIsSubmitting(true)
      try {
        const diff = await diffTransactionTasks(initialData.id, data.transaction_side, data.property_type, data.financing_type)
        if (diff.added.length > 0 || diff.removed.length > 0) {
          setTaskDiff(diff)
          setPendingData(data)
          setDiffModalOpen(true)
          setIsSubmitting(false)
          return
        }
      } catch (e) {
        console.error('Diff error', e)
        // If diff fails, fallback to normal save or show error
      }
    }

    // No relevant changes or no diff found, save normally
    return executeSave(data)
  }
  
  const onConfirmDiff = async () => {
    if (!pendingData || !taskDiff) return
    setIsApplyingDiff(true)
    const removedIds = taskDiff.removed.map((t: any) => t.id)
    await executeSave(pendingData, taskDiff.added, removedIds)
    setIsApplyingDiff(false)
    setDiffModalOpen(false)
  }

  const handleAutofillFromPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsParsingPdf(true)
    setPdfMessage(null)
    setError(null)
    try {
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`
      const buffer = await file.arrayBuffer()
      const doc = await pdfjs.getDocument({ data: buffer }).promise
      const pages: string[] = []
      for (let i = 1; i <= Math.min(doc.numPages, 25); i++) {
        const page = await doc.getPage(i)
        const content = await page.getTextContent()
        pages.push(content.items.map((it: any) => (typeof it.str === 'string' ? it.str : '')).join(' '))
      }
      const text = pages.join('\n')
      if (!text.trim()) {
        setError('El PDF parece ser una imagen escaneada sin texto seleccionable.')
        setIsParsingPdf(false)
        return
      }
      const res = await analyzeContractText(text)
      if (res.error || !res.data) {
        setError(res.error || 'No se pudo analizar el contrato.')
        setIsParsingPdf(false)
        return
      }
      const d = res.data
      if (d.propertyAddress) setValue('property_address', d.propertyAddress)
      if (d.buyerNames) setValue('buyer_names', d.buyerNames)
      if (d.sellerNames) setValue('seller_names', d.sellerNames)
      if (d.price) setValue('price', d.price)
      if (d.emdAmount) setValue('emd_amount', d.emdAmount)
      if (d.financingType) setValue('financing_type', d.financingType)
      if (d.effectiveDate) setValue('effective_date', d.effectiveDate)
      if (d.closingDate) setValue('closing_date', d.closingDate)
      const insp = d.dates.find((x) => x.key === 'INSPECTION')
      if (insp?.dueDate) setValue('inspection_deadline', insp.dueDate)

      setPdfMessage(`Contrato "${file.name}" analizado. Revisa y confirma los campos antes de guardar.`)
    } catch (err) {
      console.error('PDF autofill error:', err)
      setError('No se pudo leer el archivo PDF.')
    } finally {
      setIsParsingPdf(false)
    }
  }

  return (
    <>
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 max-w-4xl">
      {/* FR/BAR Contract PDF Autofill Banner */}
      <div className="bg-amber-50/70 border border-brand-gold/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-brand-gold/20 text-brand-black rounded-lg shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-brand-black">Autocompletar desde Contrato FR/BAR (PDF)</p>
            <p className="text-xs text-gray-600 mt-0.5">
              Sube el PDF del contrato firmado para rellenar dirección, precio, EMD, comprador/vendedor y fechas calculadas con feriados de EE. UU.
            </p>
            {pdfMessage && <p className="text-xs font-semibold text-emerald-700 mt-1">✓ {pdfMessage}</p>}
          </div>
        </div>
        <label className="relative inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand-black text-white text-xs font-semibold rounded-lg hover:bg-gray-800 cursor-pointer shrink-0 min-h-[40px]">
          {isParsingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4 text-brand-gold" />}
          <span>{isParsingPdf ? 'Analizando...' : 'Subir Contrato PDF'}</span>
          <input type="file" accept="application/pdf,.pdf" onChange={handleAutofillFromPdf} className="sr-only" disabled={isParsingPdf} />
        </label>
      </div>
      {error && (
        <div className={`border p-4 rounded-lg ${duplicateMatchId ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-danger/10 border-danger/20 text-danger'}`}>
          <div className="flex items-start gap-3">
            <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${duplicateMatchId ? 'text-amber-600' : 'text-danger'}`} />
            <div className="space-y-2 flex-1">
              <p className="font-semibold text-sm">{duplicateMatchId ? 'Posible expediente duplicado detectado' : 'Revisa la información'}</p>
              <p className="text-sm">{error}</p>
              {duplicateMatchId && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href={`/dashboard/transactions/${duplicateMatchId}`}
                    className="px-3 py-1.5 bg-amber-900 text-white text-xs font-semibold rounded-md hover:bg-black transition-colors"
                  >
                    Abrir expediente existente
                  </Link>
                  {lastSubmittedData && (
                    <button
                      type="button"
                      onClick={() => executeSave(lastSubmittedData, undefined, undefined, true)}
                      className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 text-xs font-medium rounded-md hover:bg-amber-100 transition-colors"
                    >
                      Crear otro expediente de todos modos
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="bg-blue-50/70 border border-blue-200/80 text-blue-900 px-4 py-3 rounded-lg text-xs">
        <strong>Regla de calidad de datos:</strong> Para que un expediente quede <strong>Activo (Active)</strong> y entre en las métricas financieras, requiere <strong>Precio de compra</strong>, <strong>Fecha de cierre</strong> y <strong>Tarifa TC</strong>. Si aún te falta alguno, se guardará de forma segura como <strong>Borrador (Draft)</strong>.
      </div>

      <Accordion title="Property & Basics" defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Transaction Side</label>
            <select {...register('transaction_side')} className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]">
              <option value="BUYER">Buyer</option>
              <option value="LISTING">Listing</option>
              <option value="DUAL">Dual</option>
            </select>
            {errors.transaction_side && <span className="text-danger text-xs">{errors.transaction_side.message}</span>}
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Property Type</label>
            <select {...register('property_type')} className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]">
              <option value="SINGLE_FAMILY">Single Family</option>
              <option value="CONDO">Condo</option>
              <option value="MANUFACTURED">Manufactured Home</option>
              <option value="NEW_CONSTRUCTION">New Construction</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Transaction Status</label>
            <select {...register('status')} className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]">
              <option value="DRAFT">Draft (Borrador)</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING">Pending</option>
              <option value="CLOSED">Closed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            {errors.status && <span className="text-danger text-xs">{errors.status.message}</span>}
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-brand-black mb-1">Property Address</label>
            <input {...register('property_address')} type="text" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            {errors.property_address && <span className="text-danger text-xs">{errors.property_address.message}</span>}
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">City</label>
            <input {...register('city')} type="text" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            {errors.city && <span className="text-danger text-xs">{errors.city.message}</span>}
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">State</label>
            <input {...register('state')} type="text" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            {errors.state && <span className="text-danger text-xs">{errors.state.message}</span>}
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">ZIP Code</label>
            <input {...register('zip_code')} type="text" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            {errors.zip_code && <span className="text-danger text-xs">{errors.zip_code.message}</span>}
          </div>
        </div>
      </Accordion>

      <Accordion title="Clients (Buyers / Sellers)" defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3 p-3 bg-gray-50/60 rounded-lg border border-gray-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">Buyer Details</h4>
            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Buyer(s) Names</label>
              <input {...register('buyer_names')} type="text" placeholder="John Doe, Jane Doe" className="w-full rounded-md border border-gray-300 p-2 bg-white focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            </div>
            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Buyer Email</label>
              <input {...register('buyer_email')} type="email" placeholder="buyer@email.com" className="w-full rounded-md border border-gray-300 p-2 bg-white focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            </div>
            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Buyer Phone</label>
              <input {...register('buyer_phone')} type="tel" placeholder="(555) 123-4567" className="w-full rounded-md border border-gray-300 p-2 bg-white focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            </div>
          </div>

          <div className="space-y-3 p-3 bg-gray-50/60 rounded-lg border border-gray-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">Seller Details</h4>
            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Seller(s) Names</label>
              <input {...register('seller_names')} type="text" placeholder="Acme Corp" className="w-full rounded-md border border-gray-300 p-2 bg-white focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            </div>
            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Seller Email</label>
              <input {...register('seller_email')} type="email" placeholder="seller@email.com" className="w-full rounded-md border border-gray-300 p-2 bg-white focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            </div>
            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Seller Phone</label>
              <input {...register('seller_phone')} type="tel" placeholder="(555) 987-6543" className="w-full rounded-md border border-gray-300 p-2 bg-white focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            </div>
          </div>
        </div>
      </Accordion>

      <Accordion title="Financials & Dates" defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Purchase Price ($)</label>
            <input {...register('price')} type="number" step="0.01" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            {errors.price && <span className="text-danger text-xs">{errors.price.message}</span>}
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">EMD Amount ($)</label>
            <input {...register('emd_amount')} type="number" step="0.01" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
            {errors.emd_amount && <span className="text-danger text-xs">{errors.emd_amount.message}</span>}
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">TC Commission ($)</label>
            <input {...register('commission_tc')} type="number" step="0.01" placeholder="e.g. 395" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Financing Type</label>
            <select {...register('financing_type')} className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]">
              <option value="CONVENTIONAL">Conventional</option>
              <option value="FHA">FHA</option>
              <option value="VA">VA</option>
              <option value="CASH">Cash</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <Controller
            control={control}
            name="lender_id"
            render={({ field }) => (
              <ContactSelector
                label="Lender"
                roleType="LENDER"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Effective Date</label>
            <input {...register('effective_date')} type="date" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Closing Date</label>
            <input {...register('closing_date')} type="date" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
          </div>
          <div>
            <label className="block text-sm font-medium text-brand-black mb-1">Inspection Deadline</label>
            <input {...register('inspection_deadline')} type="date" className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
          </div>
        </div>
      </Accordion>

      <Accordion title="Key Contacts (Agents, Inspector, Title)" defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Controller
            control={control}
            name="buyer_agent_id"
            render={({ field }) => (
              <ContactSelector
                label="Buyer's Agent (Realtor)"
                roleType="REALTOR"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="listing_agent_id"
            render={({ field }) => (
              <ContactSelector
                label="Listing Agent"
                roleType="REALTOR"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="inspector_id"
            render={({ field }) => (
              <ContactSelector
                label="Inspector"
                roleType="INSPECTOR"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="title_company_id"
            render={({ field }) => (
              <ContactSelector
                label="Title Company"
                roleType="TITLE"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="escrow_agent_id"
            render={({ field }) => (
              <ContactSelector
                label="Escrow Agent"
                roleType="ESCROW"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        </div>
      </Accordion>
      
      <Accordion title="Notes" defaultOpen={false}>
        <div>
          <label className="block text-sm font-medium text-brand-black mb-1">Additional Notes</label>
          <textarea {...register('notes')} rows={4} className="w-full rounded-md border border-gray-300 p-2 focus:ring-brand-gold focus:border-brand-gold min-h-[44px]" />
        </div>
      </Accordion>

      <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200">
        <button
          type="button"
          onClick={() => router.back()}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-brand-gold min-h-[44px]"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="px-4 py-2 text-sm font-medium text-brand-black bg-brand-gold rounded-md hover:bg-gold-hover focus:outline-none focus:ring-2 focus:ring-brand-gold focus:ring-offset-2 disabled:opacity-50 min-h-[44px]"
        >
          {isSubmitting ? 'Saving...' : initialData ? 'Update Transaction' : 'Create Transaction'}
        </button>
      </div>
    </form>
      <TasksDiffModal 
        isOpen={diffModalOpen}
        onClose={() => {
          setDiffModalOpen(false)
          setPendingData(null)
          setTaskDiff(null)
        }}
        onConfirm={onConfirmDiff}
        diff={taskDiff}
        isApplying={isApplyingDiff}
      />
    </>
  )
}

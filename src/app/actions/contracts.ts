'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import {
  parseFRBARContractText,
  buildFRBARSchedule,
  type FRBARContractExtraction,
  type ExtractedDateSuggestion,
  type ExtractedTaskSuggestion,
} from '@/utils/frbar-parser'

export async function analyzeContractText(rawText: string): Promise<{
  data?: FRBARContractExtraction
  error?: string
}> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const trimmed = rawText.trim()
  if (!trimmed) return { error: 'El texto del contrato está vacío.' }

  // Deterministic FR/BAR parser as reliable baseline
  const baseExtraction = parseFRBARContractText(trimmed)

  // Optional Gemini API enhancement if GEMINI_API_KEY is configured in environment
  const geminiKey = process.env.GEMINI_API_KEY
  if (geminiKey) {
    try {
      const prompt = `Extract Florida FR/BAR real estate contract fields from the text below. Return ONLY valid JSON with keys: propertyAddress (string|null), buyerNames (string|null), sellerNames (string|null), price (number|null), emdAmount (number|null), financingType ("CONVENTIONAL"|"FHA"|"VA"|"CASH"|"OTHER"), effectiveDate ("YYYY-MM-DD"|null), closingDate ("YYYY-MM-DD"|null), escrowDays (number), inspectionDays (number), loanApprovalDays (number).\n\nCONTRACT TEXT:\n${trimmed.slice(0, 18000)}`
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      )

      if (resp.ok) {
        const json = await resp.json()
        const textOut = json?.candidates?.[0]?.content?.parts?.[0]?.text
        if (textOut) {
          const parsed = JSON.parse(textOut)
          const effectiveDate = parsed.effectiveDate || baseExtraction.effectiveDate
          const closingDate = parsed.closingDate || baseExtraction.closingDate
          const escrowDays = Number(parsed.escrowDays ?? baseExtraction.escrowDays) || 3
          const inspectionDays = Number(parsed.inspectionDays ?? baseExtraction.inspectionDays) || 15
          const loanApprovalDays = Number(parsed.loanApprovalDays ?? baseExtraction.loanApprovalDays) || 30
          const financingType = parsed.financingType || baseExtraction.financingType || 'CONVENTIONAL'

          const schedule = buildFRBARSchedule({
            effectiveDate,
            closingDate,
            escrowDays,
            inspectionDays,
            loanApprovalDays,
            financingType,
          })

          return {
            data: {
              propertyAddress: parsed.propertyAddress || baseExtraction.propertyAddress,
              buyerNames: parsed.buyerNames || baseExtraction.buyerNames,
              sellerNames: parsed.sellerNames || baseExtraction.sellerNames,
              price: parsed.price ?? baseExtraction.price,
              emdAmount: parsed.emdAmount ?? baseExtraction.emdAmount,
              financingType,
              effectiveDate,
              closingDate,
              escrowDays,
              inspectionDays,
              loanApprovalDays,
              dates: schedule.dates,
              tasks: schedule.tasks,
              sourceMode: 'AI_ASSISTED',
            },
          }
        }
      }
    } catch (err) {
      console.warn('Optional Gemini contract extraction fallback to FR/BAR parser:', err)
    }
  }

  return { data: baseExtraction }
}

export async function recalculateFRBARScheduleAction(params: {
  effectiveDate?: string
  closingDate?: string
  escrowDays: number
  inspectionDays: number
  loanApprovalDays: number
  financingType: 'CONVENTIONAL' | 'FHA' | 'VA' | 'CASH' | 'OTHER'
}) {
  return buildFRBARSchedule(params)
}

export async function applyConfirmedContractSchedule(
  transactionId: string,
  payload: {
    effectiveDate?: string
    closingDate?: string
    inspectionDeadline?: string
    price?: number
    emdAmount?: number
    dates: ExtractedDateSuggestion[]
    tasks: ExtractedTaskSuggestion[]
    generateWelcomeDraft?: boolean
  }
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { data: userData } = await supabase
    .from('users')
    .select('org_id, id')
    .eq('auth_id', user.id)
    .single()
  if (!userData?.org_id) return { error: 'No organization found' }

  const { data: tx } = await supabase
    .from('transactions')
    .select('id, property_address, buyer_names, seller_names, org_id')
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)
    .single()

  if (!tx) return { error: 'Transaction not found' }

  // 1. Update core transaction dates/amounts if confirmed
  const txUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }
  if (payload.effectiveDate) txUpdates.effective_date = payload.effectiveDate
  if (payload.closingDate) txUpdates.closing_date = payload.closingDate
  if (payload.inspectionDeadline) txUpdates.inspection_deadline = payload.inspectionDeadline
  if (payload.price && payload.price > 0) txUpdates.price = payload.price
  if (payload.emdAmount && payload.emdAmount > 0) txUpdates.emd_amount = payload.emdAmount

  await supabase
    .from('transactions')
    .update(txUpdates)
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)

  // 2. Insert confirmed dates into transaction_dates (skip duplicates by name)
  const { data: existingDates } = await supabase
    .from('transaction_dates')
    .select('name, type')
    .eq('transaction_id', transactionId)

  const existingDateNames = new Set((existingDates || []).map((d) => d.name.toLowerCase()))

  const datesToInsert = payload.dates
    .filter((d) => d.dueDate && !existingDateNames.has(d.name.toLowerCase()))
    .map((d) => ({
      transaction_id: transactionId,
      name: d.name,
      type: d.type,
      due_date: d.dueDate,
      original_date: d.dueDate,
      contractual_source: d.clauseSource,
      notes: d.adjustmentReason || null,
      status: d.key === 'EFFECTIVE_DATE' ? 'COMPLETED' : 'PENDING',
    }))

  if (datesToInsert.length > 0) {
    await supabase.from('transaction_dates').insert(datesToInsert)
  }

  // 3. Insert confirmed tasks into tasks (skip duplicates by title)
  const { data: existingTasks } = await supabase
    .from('tasks')
    .select('title')
    .eq('transaction_id', transactionId)

  const existingTaskTitles = new Set((existingTasks || []).map((t) => t.title.toLowerCase()))

  const tasksToInsert = payload.tasks
    .filter((t) => t.title && !existingTaskTitles.has(t.title.toLowerCase()))
    .map((t) => ({
      transaction_id: transactionId,
      title: t.title,
      description: t.description,
      category: t.category,
      due_date: t.dueDate || null,
      priority: t.priority || 'MEDIUM',
      status: 'PENDING',
    }))

  if (tasksToInsert.length > 0) {
    await supabase.from('tasks').insert(tasksToInsert)
  }

  // 4. Optionally create an Email Draft for "Under Contract / Open Title" (never auto-sent!)
  if (payload.generateWelcomeDraft) {
    await supabase.from('communication_logs').insert({
      transaction_id: transactionId,
      type: 'Email Draft',
      method: 'Email',
      subject: `Under Contract & Key Dates: ${tx.property_address}`,
      summary: `Borrador generado automáticamente al confirmar fechas del contrato.\nBuyer: ${tx.buyer_names || 'N/A'} | Seller: ${tx.seller_names || 'N/A'}\nEffective: ${payload.effectiveDate || 'TBD'} | Closing: ${payload.closingDate || 'TBD'}`,
      user_id: userData.id,
    })
  }

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/today')
  revalidatePath('/dashboard/calendar')
  revalidatePath(`/dashboard/transactions/${transactionId}`)
  revalidatePath(`/dashboard/transactions/${transactionId}/dates`)
  revalidatePath(`/dashboard/transactions/${transactionId}/tasks`)
  revalidatePath(`/dashboard/transactions/${transactionId}/communication`)

  return {
    success: true,
    insertedDates: datesToInsert.length,
    insertedTasks: tasksToInsert.length,
  }
}

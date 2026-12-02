'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'

export async function updateTCBilling(
  transactionId: string,
  updates: {
    tc_fee_status?: 'PENDING_INVOICE' | 'INVOICED' | 'PAID'
    tc_fee_payer?: 'TITLE' | 'AGENT' | 'BUYER' | 'SELLER'
    generateReminderDraft?: boolean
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
    .select('id, property_address, commission_tc, tc_fee_payer, tc_fee_status, closing_date')
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)
    .single()

  if (!tx) return { error: 'Transaction not found' }

  const nowIso = new Date().toISOString()
  const payload: Record<string, unknown> = { updated_at: nowIso }

  if (updates.tc_fee_payer) payload.tc_fee_payer = updates.tc_fee_payer
  if (updates.tc_fee_status) {
    payload.tc_fee_status = updates.tc_fee_status
    if (updates.tc_fee_status === 'INVOICED') {
      payload.tc_fee_invoiced_at = nowIso
    } else if (updates.tc_fee_status === 'PAID') {
      payload.tc_fee_paid_at = nowIso
    }
  }

  const { error } = await supabase
    .from('transactions')
    .update(payload)
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)

  if (error) return { error: error.message }

  if (updates.generateReminderDraft) {
    const payer = updates.tc_fee_payer || tx.tc_fee_payer || 'TITLE'
    const fee = tx.commission_tc ? `$${Number(tx.commission_tc).toLocaleString()}` : 'tarifa TC'
    await supabase.from('communication_logs').insert({
      transaction_id: transactionId,
      type: 'Email Draft',
      method: 'Email',
      subject: `Recordatorio de Pago TC Fee (${fee}) — ${tx.property_address}`,
      summary: `Borrador de recordatorio (+7 días) dirigido a ${payer} para el cobro de ${fee} correspondiente al cierre del ${tx.closing_date || 'reciente'} en ${tx.property_address}.`,
      user_id: userData.id,
    })
  }

  revalidatePath('/dashboard')
  revalidatePath(`/dashboard/transactions/${transactionId}`)
  revalidatePath(`/dashboard/transactions/${transactionId}/communication`)
  return { success: true }
}

export async function recordLenderCheckin(
  transactionId: string,
  payload: {
    status: string
    notes?: string
    createOutreachDraft?: boolean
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
    .select('id, property_address, financing_type, closing_date, buyer_names')
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)
    .single()
  if (!tx) return { error: 'Transaction not found' }

  const nowIso = new Date().toISOString()

  if (!payload.createOutreachDraft) {
    const { error } = await supabase
      .from('transactions')
      .update({
        lender_checkin_status: payload.status,
        lender_checkin_notes: payload.notes || null,
        lender_last_checkin_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', transactionId)
      .eq('org_id', userData.org_id)

    if (error) return { error: error.message }

    await supabase.from('communication_logs').insert({
      transaction_id: transactionId,
      type: 'Note',
      method: 'Lender Check-in',
      subject: `Lender Check-in Semanal: ${payload.status}`,
      summary: payload.notes || `Estado actualizado del préstamo (${tx.financing_type}): ${payload.status}`,
      user_id: userData.id,
    })
  } else {
    const loanType = tx.financing_type || 'CONVENTIONAL'
    const loanSpecificQuestions =
      loanType === 'FHA'
        ? '1) ¿FHA Case Number asignado?\n2) ¿Appraisal ordenado/recibido y sin reparaciones FHA pendientes?\n3) ¿Condo/HOA aprobado FHA (si aplica)?\n4) ¿Fecha estimada de Clear to Close (CTC)?'
        : loanType === 'VA'
        ? '1) ¿VA Appraisal ordenado y sin aviso Tidewater?\n2) ¿Termite/WDO y Certificate of Eligibility verificados?\n3) ¿Fecha estimada de Clear to Close (CTC)?'
        : '1) ¿Condiciones de Underwriting pendientes por el comprador?\n2) ¿Appraisal completado y valor aprobado?\n3) ¿Initial CD emitido para cumplir regla de 3 días?\n4) ¿Fecha estimada de Clear to Close (CTC)?'

    await supabase.from('communication_logs').insert({
      transaction_id: transactionId,
      type: 'Email Draft',
      method: 'Email',
      subject: `Weekly Loan Status Check (${loanType}) — ${tx.property_address}`,
      summary: `Hola, para mantener el cierre del ${tx.closing_date || 'TBD'} en tiempo para ${tx.buyer_names || 'el comprador'}, ¿nos confirmas por favor?:\n\n${loanSpecificQuestions}`,
      user_id: userData.id,
    })
  }

  revalidatePath('/dashboard')
  revalidatePath(`/dashboard/transactions/${transactionId}/communication`)
  return { success: true }
}

export async function markPostCloseMilestone(
  transactionId: string,
  milestone: 'REVIEW_3D' | 'REFERRAL_30D' | 'ANNIVERSARY_365D'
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
    .select('id, property_address, buyer_names')
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)
    .single()
  if (!tx) return { error: 'Transaction not found' }

  const nowIso = new Date().toISOString()
  const columnMap = {
    REVIEW_3D: 'post_close_review_sent_at',
    REFERRAL_30D: 'post_close_referral_sent_at',
    ANNIVERSARY_365D: 'post_close_anniversary_sent_at',
  } as const

  const labelMap = {
    REVIEW_3D: {
      subject: `¡Felicidades por tu nueva casa! ¿Nos regalas una reseña? — ${tx.property_address}`,
      body: `Hola ${tx.buyer_names || ''}, han pasado 3 días desde tu cierre en ${tx.property_address}. Si quedaste feliz con nuestro acompañamiento, nos ayudaría muchísimo una reseña breve.`,
    },
    REFERRAL_30D: {
      subject: `Primer mes en ${tx.property_address} + Programa de Referidos`,
      body: `Hola ${tx.buyer_names || ''}, ¡feliz primer mes en tu propiedad! Si conoces a algún familiar o amigo pensando en comprar o vender, estaré encantada de ayudarles con el mismo cuidado.`,
    },
    ANNIVERSARY_365D: {
      subject: `¡Feliz 1er Aniversario de tu casa en ${tx.property_address}!`,
      body: `Hola ${tx.buyer_names || ''}, hoy se cumple un año desde tu cierre en ${tx.property_address}. ¡Muchas felicidades! Aquí seguimos a tu orden para cualquier duda sobre tu propiedad o refinanciamiento.`,
    },
  } as const

  const { error } = await supabase
    .from('transactions')
    .update({
      [columnMap[milestone]]: nowIso,
      updated_at: nowIso,
    })
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)

  if (error) return { error: error.message }

  await supabase.from('communication_logs').insert({
    transaction_id: transactionId,
    type: 'Email Draft',
    method: 'Email',
    subject: labelMap[milestone].subject,
    summary: labelMap[milestone].body,
    user_id: userData.id,
  })

  revalidatePath('/dashboard')
  revalidatePath(`/dashboard/transactions/${transactionId}/communication`)
  return { success: true }
}

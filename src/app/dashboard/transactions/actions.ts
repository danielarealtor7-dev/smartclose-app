'use server'

import { createClient } from '@/utils/supabase/server'
import { TransactionSchema, TransactionStatusSchema } from '@/types'
import { revalidatePath } from 'next/cache'
import {
  findDuplicateTransaction,
  checkTransactionCompleteness,
} from '@/utils/address'

function sanitizeTransactionFields(data: Record<string, unknown>) {
  const sanitized: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (value === '' || value === undefined) {
      sanitized[key] = null
    } else {
      sanitized[key] = value
    }
  }
  return sanitized
}

export async function createTransaction(formData: Record<string, unknown>) {
  const supabase = await createClient()

  // Verify org_id
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  // Get user's org
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No organization found' }

  const ignoreDuplicate = Boolean(formData.ignoreDuplicateWarning)

  // Validate form data
  const validatedFields = TransactionSchema.safeParse(formData)

  if (!validatedFields.success) {
    const errorMsg = Object.values(validatedFields.error.flatten().fieldErrors).flat().join(', ')
    return { error: errorMsg || 'Validation failed', details: validatedFields.error.flatten() }
  }

  const payload = sanitizeTransactionFields(validatedFields.data)

  // 1. Duplicate check using USPS normalized address + closing_date + buyer_names
  if (!ignoreDuplicate) {
    const { data: existingTxs } = await supabase
      .from('transactions')
      .select('id, property_address, buyer_names, closing_date, effective_date, status')
      .eq('org_id', userData.org_id)
      .eq('is_archived', false)

    const dup = findDuplicateTransaction(
      {
        property_address: payload.property_address as string | null,
        buyer_names: payload.buyer_names as string | null,
        closing_date: payload.closing_date as string | null,
      },
      existingTxs || []
    )

    if (dup.isDuplicate) {
      return {
        error: dup.reason || 'Posible expediente duplicado detectado.',
        duplicateWarning: true,
        matchedTransactionId: dup.matchedTransaction?.id,
        matchedAddress: dup.matchedTransaction?.property_address,
      }
    }
  }

  // 2. Mandatory fields before ACTIVE: without price > 0, closing_date, and commission_tc -> save as DRAFT ("Borrador")
  const completeness = checkTransactionCompleteness(payload)
  let savedAsDraft = false
  if ((payload.status === 'ACTIVE' || !payload.status) && !completeness.isComplete) {
    payload.status = 'DRAFT'
    savedAsDraft = true
  }

  const { data, error } = await supabase
    .from('transactions')
    .insert({
      ...payload,
      org_id: userData.org_id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single()

  if (error) {
    console.error('Error creating transaction:', error)
    return { error: error.message || 'Failed to create transaction. Please try again.' }
  }

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/transactions')
  return { success: true, data, savedAsDraft, missingFields: completeness.missingFields }
}

export async function updateTransaction(id: string, formData: Record<string, unknown>) {
  const supabase = await createClient()
  
  const validatedFields = TransactionSchema.safeParse(formData)

  if (!validatedFields.success) {
    const errorMsg = Object.values(validatedFields.error.flatten().fieldErrors).flat().join(', ')
    return { error: errorMsg || 'Validation failed', details: validatedFields.error.flatten() }
  }

  const payload = sanitizeTransactionFields(validatedFields.data)

  // Fetch existing status so we never disrupt Daniela's already-active transactions,
  // while strictly guarding activation from DRAFT -> ACTIVE
  const { data: currentTx } = await supabase
    .from('transactions')
    .select('status')
    .eq('id', id)
    .single()

  const completeness = checkTransactionCompleteness(payload)
  if (currentTx?.status === 'DRAFT' && payload.status === 'ACTIVE' && !completeness.isComplete) {
    return {
      error: `No se puede activar el expediente todavía. Faltan campos obligatorios: ${completeness.missingFields.join(', ')}. (Guárdalo como Borrador mientras completas los datos).`,
    }
  }

  const { data, error } = await supabase
    .from('transactions')
    .update({
      ...payload,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single()

  if (error) {
    console.error('Error updating transaction:', error)
    return { error: error.message || 'Failed to update transaction.' }
  }

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/transactions')
  revalidatePath(`/dashboard/transactions/${id}`)
  revalidatePath('/dashboard/today')
  return { success: true, data }
}

export async function updateTransactionStatus(id: string, status: string) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id, id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No organization found' }

  const parsedStatus = TransactionStatusSchema.safeParse(status)
  if (!parsedStatus.success) {
    return { error: 'Invalid transaction status.' }
  }

  const { data: currentTx } = await supabase
    .from('transactions')
    .select('property_address, price, closing_date, commission_tc, tc_fee_status, tc_fee_payer')
    .eq('id', id)
    .eq('org_id', userData.org_id)
    .single()

  if (parsedStatus.data === 'ACTIVE' && currentTx) {
    const completeness = checkTransactionCompleteness(currentTx)
    if (!completeness.isComplete) {
      return {
        error: `Para activar este expediente primero completa: ${completeness.missingFields.join(', ')}.`,
      }
    }
  }

  const nowIso = new Date().toISOString()
  const updatePayload: Record<string, unknown> = {
    status: parsedStatus.data,
    updated_at: nowIso,
  }

  // When manually closed, auto-prepare TC Fee invoice draft if fee > 0 and not already paid/invoiced
  const shouldGenerateInvoiceDraft =
    parsedStatus.data === 'CLOSED' &&
    currentTx &&
    Number(currentTx.commission_tc || 0) > 0 &&
    currentTx.tc_fee_status !== 'PAID' &&
    currentTx.tc_fee_status !== 'INVOICED'

  if (shouldGenerateInvoiceDraft) {
    updatePayload.tc_fee_status = 'INVOICED'
    updatePayload.tc_fee_invoiced_at = nowIso
  }

  const { error } = await supabase
    .from('transactions')
    .update(updatePayload)
    .eq('id', id)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Error updating transaction status:', error)
    return { error: error.message || 'Failed to update transaction status.' }
  }

  if (shouldGenerateInvoiceDraft && currentTx) {
    const payer = currentTx.tc_fee_payer || 'TITLE'
    const feeStr = `$${Number(currentTx.commission_tc).toLocaleString()}`
    await supabase.from('communication_logs').insert({
      transaction_id: id,
      type: 'Email Draft',
      method: 'Email',
      subject: `Factura / CDA Tarifa TC (${feeStr}) — ${currentTx.property_address}`,
      summary: `Borrador de factura generado al cerrar el expediente.\nPagador asignado: ${payer}\nMonto: ${feeStr}\nPropiedad: ${currentTx.property_address}\nFecha de cierre: ${currentTx.closing_date || 'Hoy'}`,
      user_id: userData.id,
    })
  }

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/transactions')
  revalidatePath('/dashboard/archive')
  revalidatePath('/dashboard/today')
  revalidatePath(`/dashboard/transactions/${id}`)
  revalidatePath(`/dashboard/transactions/${id}/communication`)
  return { success: true, status: parsedStatus.data }
}


export async function archiveTransaction(id: string) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No organization found' }

  const { error } = await supabase
    .from('transactions')
    .update({
      is_archived: true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Error archiving transaction:', error)
    return { error: error.message || 'Failed to archive transaction.' }
  }

  revalidatePath('/dashboard/transactions')
  revalidatePath('/dashboard/archive')
  revalidatePath(`/dashboard/transactions/${id}`)
  return { success: true }
}

export async function restoreTransaction(id: string) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No organization found' }

  const { error } = await supabase
    .from('transactions')
    .update({
      is_archived: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Error restoring transaction:', error)
    return { error: error.message || 'Failed to restore transaction.' }
  }

  revalidatePath('/dashboard/transactions')
  revalidatePath('/dashboard/archive')
  revalidatePath(`/dashboard/transactions/${id}`)
  return { success: true }
}


export async function deleteTransaction(id: string) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No organization found' }

  // Delete child records first to ensure clean cascade
  await supabase.from('tasks').delete().eq('transaction_id', id)
  await supabase.from('transaction_dates').delete().eq('transaction_id', id)
  await supabase.from('communication_logs').delete().eq('transaction_id', id)

  const { error } = await supabase
    .from('transactions')
    .delete()
    .eq('id', id)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Error deleting transaction:', error)
    return { error: 'Failed to delete transaction.' }
  }

  revalidatePath('/dashboard/transactions')
  return { success: true }
}


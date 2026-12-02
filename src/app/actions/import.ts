'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import {
  findDuplicateTransaction,
  checkTransactionCompleteness,
  type ExistingTransactionRef,
} from '@/utils/address'

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const RowSchema = z.object({
  clientName: z.string().optional(),
  propertyAddress: z.string().optional(),
  realtor: z.string().optional(),
  effectiveDay: z.string().optional(),
  closingDay: z.string().optional(),
  loanType: z.string().optional(),
  price: z.number().nullable().optional(),
  commissionTc: z.number().nullable().optional(),

  ebba: z.string().optional(),
  contract: z.string().optional(),
  fhaVa: z.string().optional(),
  compensation: z.string().optional(),
  escrow: z.string().optional(),
  lbpDisc: z.string().optional(),
  floodDisc: z.string().optional(),
  mlsProfile: z.string().optional(),
  spd: z.string().optional(),
  addendum: z.string().optional(),
  inspection: z.string().optional(),

  importRowNumber: z.number(),
})

type Row = z.infer<typeof RowSchema>

interface ImportBatchData {
  filename: string
  worksheet: string
  rows: Row[]
}

function parseBool(val?: string) {
  if (!val) return false
  return val.toLowerCase() === 'true'
}

function normalizeSpreadsheetDate(val?: string | null): string | null {
  if (!val) return null
  const trimmed = val.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed

  // Try MM/DD/YYYY or M/D/YYYY
  const mdy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (mdy) {
    const mm = mdy[1].padStart(2, '0')
    const dd = mdy[2].padStart(2, '0')
    return `${mdy[3]}-${mm}-${dd}`
  }

  const parsed = new Date(trimmed)
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear()
    const m = String(parsed.getMonth() + 1).padStart(2, '0')
    const d = String(parsed.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  return null
}

export async function processImportBatch(batchData: ImportBatchData) {
  const supabase = await createClient()

  // 1. Get user and org
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData?.user) throw new Error('Unauthorized')

  const { data: profile } = await supabase
    .from('users')
    .select('org_id, id')
    .eq('auth_id', userData.user.id)
    .single()

  if (!profile?.org_id) throw new Error('Organization not found')
  const orgId = profile.org_id
  const userId = profile.id

  // 2. Create the import batch
  const { data: batch, error: batchError } = await supabase
    .from('import_batches')
    .insert({
      org_id: orgId,
      filename: batchData.filename,
      worksheet: batchData.worksheet,
      total_rows: batchData.rows.length,
      imported_rows: 0,
      status: 'COMPLETED',
      created_by: userId,
    })
    .select('id')
    .single()

  if (batchError) {
    console.error('Error creating import batch:', batchError)
    throw new Error('Failed to create import batch')
  }

  const batchId = batch.id
  let importedCount = 0
  let draftCount = 0

  // 3. Process each row
  for (const row of batchData.rows) {
    if (!row.clientName && !row.propertyAddress) continue

    const propertyType = 'SINGLE_FAMILY'
    let financingType = 'CONVENTIONAL'
    if (row.loanType?.toLowerCase().includes('cash')) financingType = 'CASH'
    if (row.loanType?.toLowerCase().includes('fha')) financingType = 'FHA'
    if (row.loanType?.toLowerCase().includes('va')) financingType = 'VA'

    const effectiveISO = normalizeSpreadsheetDate(row.effectiveDay)
    const closingISO = normalizeSpreadsheetDate(row.closingDay)
    const priceVal = row.price ?? null
    const commissionVal = row.commissionTc ?? null

    // Enforce completeness rule: without price > 0, closing_date, and commission_tc -> DRAFT ("Borrador")
    const completeness = checkTransactionCompleteness({
      price: priceVal,
      closing_date: closingISO,
      commission_tc: commissionVal,
    })
    const initialStatus = completeness.isComplete ? 'ACTIVE' : 'DRAFT'

    const { data: tx, error: txError } = await supabase
      .from('transactions')
      .insert({
        org_id: orgId,
        buyer_names: row.clientName || null,
        property_address: row.propertyAddress || 'Unknown Address',
        property_type: propertyType,
        financing_type: financingType,
        transaction_side: 'BUYER',
        status: initialStatus,
        price: priceVal ?? 0,
        commission_tc: commissionVal,
        effective_date: effectiveISO,
        closing_date: closingISO,
        import_batch_id: batchId,
        import_row_number: row.importRowNumber,
      })
      .select('id')
      .single()

    if (txError) {
      console.error('Error inserting transaction:', txError)
      continue
    }

    importedCount++
    if (initialStatus === 'DRAFT') draftCount++

    // Insert Checkbox Tasks
    const taskMapping = [
      { key: 'ebba', name: 'EBBA' },
      { key: 'contract', name: 'Contract' },
      { key: 'fhaVa', name: 'FHA/VA' },
      { key: 'compensation', name: 'Compensation' },
      { key: 'escrow', name: 'Escrow' },
      { key: 'lbpDisc', name: 'LBP Disc' },
      { key: 'floodDisc', name: 'Flood Disc' },
      { key: 'mlsProfile', name: 'MLS Profile' },
      { key: 'spd', name: 'SPD' },
      { key: 'addendum', name: 'Addendum' },
      { key: 'inspection', name: 'Inspection' },
    ]

    const tasksToInsert = []
    for (const mapping of taskMapping) {
      const val = row[mapping.key as keyof Row] as string | undefined
      if (val !== undefined) {
        const isCompleted = parseBool(val)
        tasksToInsert.push({
          transaction_id: tx.id,
          title: mapping.name,
          category: 'Other',
          status: isCompleted ? 'COMPLETED' : 'PENDING',
          priority: 'MEDIUM',
        })
      }
    }

    if (tasksToInsert.length > 0) {
      await supabase.from('tasks').insert(tasksToInsert)
    }
  }

  // Update batch with imported count
  await supabase
    .from('import_batches')
    .update({ imported_rows: importedCount })
    .eq('id', batchId)

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/transactions')
  return { success: true, batchId, importedCount, draftCount }
}

export async function undoImportBatch(batchId: string) {
  const supabase = await createClient()

  const { data: batch, error: batchError } = await supabase
    .from('import_batches')
    .select('*')
    .eq('id', batchId)
    .single()

  if (batchError || !batch) throw new Error('Batch not found')
  if (batch.status === 'UNDONE') throw new Error('Batch already undone')

  const { data: txs, error: txError } = await supabase
    .from('transactions')
    .select('id, created_at, updated_at')
    .eq('import_batch_id', batchId)

  if (txError) throw new Error('Failed to fetch transactions')

  const modifiedTxs = txs.filter((tx) => {
    const created = new Date(tx.created_at).getTime()
    const updated = new Date(tx.updated_at).getTime()
    return updated - created > 5000
  })

  if (modifiedTxs.length > 0) {
    throw new Error('Cannot undo this import batch. Some records have already been edited manually.')
  }

  const { error: deleteError } = await supabase
    .from('transactions')
    .delete()
    .eq('import_batch_id', batchId)

  if (deleteError) throw new Error('Failed to delete transactions')

  await supabase
    .from('import_batches')
    .update({ status: 'UNDONE', imported_rows: 0 })
    .eq('id', batchId)

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/transactions')
  return { success: true }
}

interface PreviewRowData {
  clientName?: string
  propertyAddress?: string
  effectiveDay?: string
  closingDay?: string
  index: number
}

export async function previewImportBatch(rows: PreviewRowData[]) {
  const supabase = await createClient()

  const { data: userData } = await supabase.auth.getUser()
  if (!userData?.user) throw new Error('Unauthorized')

  const { data: profile } = await supabase
    .from('users')
    .select('org_id')
    .eq('auth_id', userData.user.id)
    .single()

  if (!profile?.org_id) throw new Error('Organization not found')
  const orgId = profile.org_id

  // Fetch existing transactions in the organization
  const { data: existingTxs } = await supabase
    .from('transactions')
    .select('id, buyer_names, property_address, effective_date, closing_date, status')
    .eq('org_id', orgId)
    .eq('is_archived', false)

  const dbRefs: ExistingTransactionRef[] = (existingTxs || []).map((tx) => ({
    id: tx.id,
    property_address: tx.property_address,
    buyer_names: tx.buyer_names,
    effective_date: tx.effective_date,
    closing_date: tx.closing_date,
    status: tx.status,
  }))

  const seenInBatch: ExistingTransactionRef[] = []

  const results = rows.map((row) => {
    const rBuyer = (row.clientName || '').trim()
    const rAddress = (row.propertyAddress || '').trim()
    const rClosing = normalizeSpreadsheetDate(row.closingDay)

    if (!rBuyer && !rAddress) {
      return {
        index: row.index,
        classification: 'Ignored',
        reason: 'Fila vacía sin nombre de cliente ni dirección',
      }
    }

    // 1. Check against existing DB transactions using normalized USPS address + closing date + buyer
    const dbMatch = findDuplicateTransaction(
      {
        property_address: rAddress,
        buyer_names: rBuyer,
        closing_date: rClosing,
      },
      dbRefs
    )

    if (dbMatch.isDuplicate) {
      return {
        index: row.index,
        classification: 'Possible Duplicate',
        matchedTransactionId: dbMatch.matchedTransaction?.id,
        reason: dbMatch.reason || 'Coincide con un expediente existente en el sistema',
      }
    }

    // 2. Check against previous rows in the same Excel file
    const batchMatch = findDuplicateTransaction(
      {
        property_address: rAddress,
        buyer_names: rBuyer,
        closing_date: rClosing,
      },
      seenInBatch
    )

    if (batchMatch.isDuplicate) {
      return {
        index: row.index,
        classification: 'Possible Duplicate',
        reason: `Fila repetida dentro del mismo Excel (${batchMatch.matchedTransaction?.property_address})`,
      }
    }

    seenInBatch.push({
      id: `batch-row-${row.index}`,
      property_address: rAddress,
      buyer_names: rBuyer,
      closing_date: rClosing,
      status: 'ACTIVE',
    })

    return { index: row.index, classification: 'New' }
  })

  return results
}

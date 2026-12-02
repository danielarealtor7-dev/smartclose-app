/* eslint-disable */
'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import type { Task } from '@/types'
// import { z } from 'zod'

export async function generateTransactionTasks(
  transactionId: string, 
  transactionSide: string | null,
  propertyType: string | null,
  financingType: string | null
) {
  const supabase = await createClient()
  
  // 1. Get org_id for current user
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData?.user) throw new Error('Unauthorized')
  
  const { data: profile } = await supabase.from('users').select('org_id').eq('auth_id', userData.user.id).single()
  if (!profile?.org_id) throw new Error('Organization not found')
    
  // 2. Fetch all templates for the org
  const { data: templates, error: templatesError } = await supabase.from('task_templates')
    .select('id, name, transaction_side, condition_property_type, condition_financing_type')
    .eq('org_id', profile.org_id)
    
  if (templatesError) throw new Error(templatesError.message)
    
  // 3. Filter templates based on transaction properties
  const validTemplates = templates.filter(t => {
    // Check transaction side (if specified, must match)
    if (t.transaction_side && t.transaction_side !== 'DUAL' && t.transaction_side !== transactionSide) return false
    
    // Check property type (if specified, must match)
    if (t.condition_property_type && t.condition_property_type !== propertyType) return false
    
    // Check financing type (if specified, must match)
    if (t.condition_financing_type && t.condition_financing_type !== financingType) return false
      
    return true
  })
  
  const templateIds = validTemplates.map(t => t.id)
  
  if (templateIds.length === 0) return [] // No templates match
    
  // 4. Fetch all items for valid templates
  const { data: templateItems, error: itemsError } = await (await supabase).from('task_template_items')
    .select('*')
    .in('template_id', templateIds)
    
  if (itemsError) throw new Error(itemsError.message)
    
  // 5. Build new tasks payload
  const newTasks = templateItems.map(item => ({
    transaction_id: transactionId,
    title: item.title,
    description: item.description,
    category: item.category,
    status: 'PENDING',
    priority: item.priority || 'MEDIUM',
    // Note: Due Date calculation will need to be done on the client or later in the backend 
    // by comparing `relative_due_days` against the actual `transaction_dates`
  }))
  
  return newTasks
}

export async function diffTransactionTasks(
  transactionId: string, 
  transactionSide: string | null,
  propertyType: string | null,
  financingType: string | null
) {
  const supabase = createClient()
  
  // 1. Get generated tasks based on NEW conditions
  const newTasks = await generateTransactionTasks(transactionId, transactionSide, propertyType, financingType)
  
  // 2. Get current active tasks in DB
  // We ignore COMPLETED or WAIVED tasks for the sake of the diff, or maybe we include them?
  // The rule is "No borrar tareas existentes" and "Las tareas completadas no deben reabrirse".
  const { data: currentTasks, error: currentTasksError } = await (await supabase).from('tasks')
    .select('*')
    .eq('transaction_id', transactionId)
    
  if (currentTasksError) throw new Error(currentTasksError.message)
    
  const currentTaskTitles = new Set(currentTasks.map(t => t.title))
  const newTaskTitles = new Set(newTasks.map(t => t.title))
  
  const diff = {
    added: newTasks.filter(t => !currentTaskTitles.has(t.title)),
    unchanged: currentTasks.filter(t => newTaskTitles.has(t.title)),
    removed: currentTasks.filter(t => !newTaskTitles.has(t.title) && t.status !== 'COMPLETED' && t.status !== 'WAIVED') 
    // "removed" means no longer applicable. We don't mark completed tasks as removed, they are just historical.
  }
  
  return diff
}

export async function applyTransactionTasksDiff(transactionId: string, addedTasks: any[], removedTaskIds: string[]) {
  const supabase = createClient()
  
  // 1. Insert added tasks
  if (addedTasks.length > 0) {
    const { error: insertError } = await (await supabase).from('tasks').insert(addedTasks)
    if (insertError) throw new Error(insertError.message)
  }
  
  // 2. Mark removed tasks as WAIVED (Rule: No borrar tareas)
  if (removedTaskIds.length > 0) {
    const { error: updateError } = await (await supabase).from('tasks')
      .update({ status: 'WAIVED', notes: 'Automatically waived due to transaction property changes.' })
      .in('id', removedTaskIds)
    if (updateError) throw new Error(updateError.message)
  }
  
  return { success: true }
}

export async function createTask(data: {
  transaction_id: string
  title: string
  description?: string | null
  due_date?: string | null
  status?: string
  priority?: string
  category?: string | null
  waiting_on?: string | null
  notes?: string | null
}) {
  const supabase = await createClient()

  const { data: userResp } = await supabase.auth.getUser()
  if (!userResp?.user) return { error: 'Unauthorized' }

  const { data: created, error } = await supabase
    .from('tasks')
    .insert({
      ...data,
      status: data.status || 'PENDING',
      priority: data.priority || 'MEDIUM',
    })
    .select()
    .single()

  if (error) {
    console.error('Error creating task:', error)
    return { error: error.message }
  }

  revalidatePath(`/dashboard/transactions/${data.transaction_id}/tasks`)
  return { success: true, data: created }
}

export async function updateTask(id: string, transactionId: string, data: {
  title?: string
  description?: string | null
  due_date?: string | null
  status?: string
  priority?: string
  category?: string | null
  waiting_on?: string | null
  notes?: string | null
}) {
  const supabase = await createClient()

  const { data: userResp } = await supabase.auth.getUser()
  if (!userResp?.user) return { error: 'Unauthorized' }

  const updatePayload: Record<string, unknown> = { ...data }
  if (data.status === 'COMPLETED') {
    updatePayload.completed_at = new Date().toISOString()
  } else if (data.status && data.status !== 'COMPLETED') {
    updatePayload.completed_at = null
  }

  const { data: updated, error } = await supabase
    .from('tasks')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    console.error('Error updating task:', error)
    return { error: error.message }
  }

  revalidatePath(`/dashboard/transactions/${transactionId}/tasks`)
  return { success: true, data: updated }
}

export async function deleteTask(id: string, transactionId: string) {
  const supabase = await createClient()

  const { data: userResp } = await supabase.auth.getUser()
  if (!userResp?.user) return { error: 'Unauthorized' }

  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id)

  if (error) {
    console.error('Error deleting task:', error)
    return { error: error.message }
  }

  revalidatePath(`/dashboard/transactions/${transactionId}/tasks`)
  return { success: true }
}

export async function updateTaskStatus(id: string, transactionId: string, status: string) {
  const supabase = await createClient()

  const { data: userResp } = await supabase.auth.getUser()
  if (!userResp?.user) return { error: 'Unauthorized' }

  const updatePayload: Record<string, unknown> = { status }
  if (status === 'COMPLETED') {
    updatePayload.completed_at = new Date().toISOString()
  } else {
    updatePayload.completed_at = null
  }

  const { error } = await supabase
    .from('tasks')
    .update(updatePayload)
    .eq('id', id)

  if (error) {
    return { error: error.message }
  }

  revalidatePath(`/dashboard/transactions/${transactionId}/tasks`)
  return { success: true }
}

export async function applyTemplateToTransaction(transactionId: string, templateId: string) {
  const supabase = await createClient()

  const { data: userResp } = await supabase.auth.getUser()
  if (!userResp?.user) return { error: 'Unauthorized' }

  const { data: tx, error: txError } = await supabase
    .from('transactions')
    .select('id, org_id')
    .eq('id', transactionId)
    .single()

  if (txError || !tx) {
    return { error: txError?.message || 'Transaction not found' }
  }

  const { data: templateItems, error: itemsError } = await supabase
    .from('task_template_items')
    .select('title, description, sort_order')
    .eq('template_id', templateId)
    .order('sort_order', { ascending: true })

  if (itemsError) {
    return { error: itemsError.message }
  }

  if (!templateItems || templateItems.length === 0) {
    return { error: 'La plantilla seleccionada no tiene tareas.' }
  }

  const { data: existingTasks, error: existingError } = await supabase
    .from('tasks')
    .select('title')
    .eq('transaction_id', transactionId)

  if (existingError) {
    return { error: existingError.message }
  }

  const existingTitles = new Set(
    (existingTasks || []).map((t) => t.title.trim().toLowerCase())
  )

  const tasksToInsert = templateItems
    .filter((item) => item.title && !existingTitles.has(item.title.trim().toLowerCase()))
    .map((item) => ({
      transaction_id: transactionId,
      org_id: tx.org_id,
      title: item.title,
      description: item.description ?? null,
      status: 'PENDING',
    }))

  if (tasksToInsert.length === 0) {
    return { success: true, addedCount: 0 }
  }

  const { error: insertError } = await supabase
    .from('tasks')
    .insert(tasksToInsert)

  if (insertError) {
    return { error: insertError.message }
  }

  revalidatePath(`/dashboard/transactions/${transactionId}/tasks`)
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/today')
  return { success: true, addedCount: tasksToInsert.length }
}


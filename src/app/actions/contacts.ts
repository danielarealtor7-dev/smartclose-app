'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'

const ROLE_ALIASES: Record<string, string[]> = {
  REALTOR: ['REALTOR', 'Realtor', 'BUYER_AGENT', 'LISTING_AGENT', 'Buyer Agent', 'Listing Agent'],
  BUYER_AGENT: ['REALTOR', 'Realtor', 'BUYER_AGENT', 'LISTING_AGENT', 'Buyer Agent', 'Listing Agent'],
  LISTING_AGENT: ['REALTOR', 'Realtor', 'BUYER_AGENT', 'LISTING_AGENT', 'Buyer Agent', 'Listing Agent'],
  LENDER: ['LENDER', 'Lender', 'Loan Officer'],
  TITLE: ['TITLE', 'Title Company', 'Title'],
  ESCROW: ['ESCROW', 'Escrow Agent', 'Escrow Officer', 'Escrow'],
  INSPECTOR: ['INSPECTOR', 'Inspector', 'Property Inspector'],
  CLIENT: ['CLIENT', 'Client', 'Buyer', 'Seller'],
}

export async function getContactsByRole(roleType: string) {
  const supabase = await createClient()

  // Get user's org
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: null, error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { data: null, error: 'No org found' }

  const normalizedKey = roleType.toUpperCase().trim()
  const matchingRoles = ROLE_ALIASES[normalizedKey] || [roleType]

  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .eq('org_id', userData.org_id)
    .in('role_type', matchingRoles)
    .order('first_name', { ascending: true })

  return { data, error: error?.message }
}

export async function updateContact(id: string, contactData: { first_name: string, last_name: string, role_type: string, email?: string, phone?: string }) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: null, error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { data: null, error: 'No org found' }

  const { data, error } = await supabase
    .from('contacts')
    .update({
      ...contactData,
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .eq('org_id', userData.org_id)
    .select()
    .single()

  if (error) {
    console.error('Update contact error:', error)
    return { data: null, error: 'Failed to update contact' }
  }

  revalidatePath('/dashboard/contacts')
  revalidatePath('/dashboard/transactions', 'layout')
  return { data, error: null }
}

export async function deleteContact(id: string) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No org found' }

  const { error } = await supabase
    .from('contacts')
    .delete()
    .eq('id', id)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Delete contact error:', error)
    return { error: 'Failed to delete contact. It may be linked to an active transaction.' }
  }

  revalidatePath('/dashboard/contacts')
  return { error: null }
}

export async function createContact(contactData: { first_name: string, last_name: string, role_type: string, email?: string, phone?: string }) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: null, error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { data: null, error: 'No org found' }

  const { data, error } = await supabase
    .from('contacts')
    .insert({
      ...contactData,
      org_id: userData.org_id,
      created_at: new Date().toISOString()
    })
    .select()
    .single()

  if (error) {
    console.error('Create contact error:', error)
    return { data: null, error: 'Failed to create contact' }
  }

  revalidatePath('/dashboard/contacts')
  revalidatePath('/dashboard/transactions', 'layout')
  return { data, error: null }
}
export async function getAllContacts() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: null, error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { data: null, error: 'No org found' }

  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .eq('org_id', userData.org_id)
    .order('first_name', { ascending: true })

  return { data, error: error?.message }
}

export async function updateTransactionContactRole(
  transactionId: string,
  roleField: 'buyer_agent_id' | 'listing_agent_id' | 'lender_id' | 'inspector_id' | 'title_company_id' | 'escrow_agent_id',
  contactId: string | null
) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No org found' }

  const validFields = ['buyer_agent_id', 'listing_agent_id', 'lender_id', 'inspector_id', 'title_company_id', 'escrow_agent_id']
  if (!validFields.includes(roleField)) {
    return { error: 'Invalid contact role field' }
  }

  const { error } = await supabase
    .from('transactions')
    .update({ 
      [roleField]: contactId,
      updated_at: new Date().toISOString()
    })
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Error updating transaction contact role:', error)
    return { error: error.message }
  }

  revalidatePath(`/dashboard/transactions/${transactionId}/contacts`)
  revalidatePath(`/dashboard/transactions/${transactionId}`)
  return { success: true }
}

export async function updateTransactionPrincipals(
  transactionId: string,
  data: {
    buyer_names?: string | null
    buyer_email?: string | null
    buyer_phone?: string | null
    seller_names?: string | null
    seller_email?: string | null
    seller_phone?: string | null
  }
) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  const { data: userData } = await supabase.from('users').select('org_id').eq('auth_id', user.id).single()
  if (!userData?.org_id) return { error: 'No org found' }

  const payload: Record<string, string | null> = {}
  for (const [k, v] of Object.entries(data)) {
    payload[k] = v && v.trim() ? v.trim() : null
  }

  const { error } = await supabase
    .from('transactions')
    .update({
      ...payload,
      updated_at: new Date().toISOString()
    })
    .eq('id', transactionId)
    .eq('org_id', userData.org_id)

  if (error) {
    console.error('Error updating transaction principals:', error)
    return { error: error.message }
  }

  revalidatePath(`/dashboard/transactions/${transactionId}/contacts`)
  revalidatePath(`/dashboard/transactions/${transactionId}`)
  revalidatePath(`/dashboard/transactions/${transactionId}/communication`)
  revalidatePath('/dashboard/transactions')
  return { success: true }
}



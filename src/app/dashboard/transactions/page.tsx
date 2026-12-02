import { createClient } from '@/utils/supabase/server'
import Link from 'next/link'
import { EmptyState } from '@/components/ui/EmptyState'
import { Search, FolderClosed, Plus, Upload, AlertTriangle } from 'lucide-react'
import { TransactionRowActions } from '@/components/transactions/TransactionRowActions'
import { checkTransactionCompleteness } from '@/utils/address'

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; search?: string; status?: string }>
}) {
  const resolvedParams = await searchParams
  const supabase = await createClient()
  const view = resolvedParams.view || 'active'
  const search = resolvedParams.search || ''

  // Build query
  let query = supabase.from('transactions').select('*')
  
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const in2DaysDate = new Date()
  in2DaysDate.setDate(in2DaysDate.getDate() + 2)
  const in2DaysStr = in2DaysDate.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

  const in7DaysDate = new Date()
  in7DaysDate.setDate(in7DaysDate.getDate() + 7)
  const in7DaysStr = in7DaysDate.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

  // Basic filtering based on view
  if (view === 'active') {
    query = query.eq('status', 'ACTIVE').eq('is_archived', false)
  } else if (view === 'incomplete') {
    query = query
      .in('status', ['DRAFT', 'ACTIVE', 'PENDING'])
      .eq('is_archived', false)
  } else if (view === 'closing-soon') {
    query = query
      .in('status', ['ACTIVE', 'PENDING'])
      .eq('is_archived', false)
      .gte('closing_date', todayStr)
      .lte('closing_date', in7DaysStr)
  } else if (view === 'at-risk') {
    // At Risk = vencidos o que vencen en 48 horas o menos
    query = query
      .in('status', ['ACTIVE', 'PENDING'])
      .eq('is_archived', false)
      .lte('closing_date', in2DaysStr)
  } else if (view === 'closed') {
    query = query.eq('status', 'CLOSED').eq('is_archived', false)
  } else if (view === 'cancelled') {
    query = query.eq('status', 'CANCELLED').eq('is_archived', false)
  } else if (view === 'archived') {
    query = query.eq('is_archived', true)
  } else {
    query = query.eq('is_archived', false)
  }

  // Text Search
  if (search) {
    query = query.or(`property_address.ilike.%${search}%,buyer_names.ilike.%${search}%,seller_names.ilike.%${search}%`)
  }

  // Order
  query = query.order('created_at', { ascending: false })

  const { data: transactions } = await query

  const rawData = transactions || []
  const displayData =
    view === 'incomplete'
      ? rawData.filter(
          (tx) => tx.status === 'DRAFT' || !checkTransactionCompleteness(tx).isComplete
        )
      : rawData

  const views = [
    { id: 'active', label: 'Active' },
    { id: 'incomplete', label: 'Borradores / Incompletos' },
    { id: 'closing-soon', label: 'Closing Soon' },
    { id: 'at-risk', label: 'At Risk (≤48h)' },
    { id: 'closed', label: 'Closed' },
    { id: 'cancelled', label: 'Cancelled' },
    { id: 'archived', label: 'Archived' },
  ]


  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-black tracking-tight">Transactions</h1>
          <p className="mt-1 text-sm text-text-muted">Manage all your real estate transactions.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link 
            href="/dashboard/transactions/import"
            className="inline-flex items-center justify-center rounded-md bg-white border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-brand-gold min-h-[44px]"
          >
            <Upload className="mr-2 h-4 w-4 text-gray-500" />
            Import Excel
          </Link>
          <Link 
            href="/dashboard/transactions/new"
            className="inline-flex items-center justify-center rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-black hover:bg-gold-hover focus:outline-none focus:ring-2 focus:ring-brand-gold focus:ring-offset-2 min-h-[44px]"
          >
            <Plus className="mr-2 h-4 w-4" />
            New Transaction
          </Link>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col md:flex-row gap-4 justify-between bg-white p-4 rounded-md shadow-sm border border-gray-100">
        <div className="flex space-x-2 overflow-x-auto pb-2 md:pb-0 hide-scrollbar flex-1">
          {views.map((v) => (
            <Link
              key={v.id}
              href={`/dashboard/transactions?view=${v.id}${search ? `&search=${encodeURIComponent(search)}` : ''}`}
              className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors min-h-[44px] flex items-center ${
                view === v.id
                  ? 'bg-brand-black text-brand-gold'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {v.label}
            </Link>
          ))}
        </div>
        
        <form method="GET" action="/dashboard/transactions" className="flex gap-2">
          <input type="hidden" name="view" value={view} />
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input 
              type="text" 
              name="search"
              defaultValue={search}
              placeholder="Search by client or address..." 
              className="pl-9 pr-4 py-2 border border-gray-300 rounded-md text-sm focus:ring-brand-gold focus:border-brand-gold w-full md:w-64 min-h-[44px]"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 min-h-[44px] flex items-center justify-center"
          >
            Search
          </button>
        </form>
      </div>

      {/* Transactions List */}
      {displayData.length === 0 ? (
        <EmptyState 
          title="No transactions found"
          description={`There are no transactions matching your current view or search criteria.`}
          icon={FolderClosed}
        />
      ) : (
        <div className="bg-white shadow-sm rounded-md border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs font-semibold border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4">Property</th>
                  <th className="px-6 py-4">Client</th>
                  <th className="px-6 py-4">Price</th>
                  <th className="px-6 py-4">Closing Date</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {displayData.map((tx: any) => {
                  const completeness = checkTransactionCompleteness(tx)
                  const isMissingRequired =
                    tx.status !== 'CLOSED' && tx.status !== 'CANCELLED' && !completeness.isComplete
                  return (
                  <tr key={String(tx.id)} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 font-medium text-brand-black">
                      <Link href={`/dashboard/transactions/${tx.id}`} className="hover:text-brand-gold hover:underline block">
                        {tx.property_address}
                      </Link>
                      {isMissingRequired && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded">
                          <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                          Falta: {completeness.missingFields.map((f) => f.split(' (')[0]).join(', ')}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-gray-600">{tx.buyer_names || tx.seller_names || 'N/A'}</td>
                    <td className="px-6 py-4 text-gray-600">
                      {Number(tx.price || 0) > 0 ? `$${Number(tx.price).toLocaleString()}` : <span className="text-amber-600 italic text-xs">Sin precio</span>}
                    </td>
                    <td className="px-6 py-4 text-gray-600">{tx.closing_date || <span className="text-amber-600 italic text-xs">TBD</span>}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        tx.status === 'DRAFT' ? 'bg-amber-100 text-amber-800' :
                        tx.status === 'ACTIVE' ? 'bg-green-100 text-green-800' :
                        tx.status === 'PENDING' ? 'bg-yellow-100 text-yellow-800' :
                        tx.status === 'CLOSED' ? 'bg-blue-100 text-blue-800' :
                        'bg-gray-100 text-gray-800'
                      }`}>
                        {tx.status === 'DRAFT' ? 'BORRADOR' : tx.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <TransactionRowActions id={String(tx.id)} address={tx.property_address || 'Property'} status={String(tx.status || 'ACTIVE')} isArchived={Boolean(tx.is_archived)} />
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

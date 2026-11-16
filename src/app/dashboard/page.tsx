import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'

export default async function DashboardPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const { data: profile } = await supabase
    .from('users')
    .select('org_id')
    .eq('auth_id', user.id)
    .single()

  let activeCount = 0
  let closedCount = 0
  let pendingTasksCount = 0

  if (profile?.org_id) {
    const { count: aCount } = await supabase
      .from('transactions')
      .select('*', { count: 'exact', head: true })
      .eq('org_id', profile.org_id)
      .eq('status', 'ACTIVE')
      .eq('is_archived', false)

    const { count: cCount } = await supabase
      .from('transactions')
      .select('*', { count: 'exact', head: true })
      .eq('org_id', profile.org_id)
      .eq('status', 'CLOSED')
      .eq('is_archived', false)

    const { count: tCount } = await supabase
      .from('tasks')
      .select('id, transactions!inner(org_id, is_archived, status)', { count: 'exact', head: true })
      .eq('transactions.org_id', profile.org_id)
      .eq('transactions.is_archived', false)
      .neq('transactions.status', 'CLOSED')
      .in('status', ['TODO', 'PENDING', 'IN_PROGRESS', 'WAITING'])

    activeCount = aCount || 0
    closedCount = cCount || 0
    pendingTasksCount = tCount || 0
  }

  return (
    <div>
      <header className="mb-8">
        <h2 className="text-2xl font-bold text-brand-black">Overview</h2>
        <p className="text-sm text-text-muted mt-1">Welcome back to the secure portal.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link href="/dashboard/transactions?view=active" className="bg-white rounded-lg shadow-sm p-6 border-t-2 border-brand-gold hover:shadow-md transition-shadow">
          <h3 className="text-text-main font-semibold text-sm">Active Deals</h3>
          <p className="text-3xl font-bold text-brand-black mt-2">{activeCount}</p>
        </Link>
        <Link href="/dashboard/transactions?view=closed" className="bg-white rounded-lg shadow-sm p-6 border-t-2 border-blue-500 hover:shadow-md transition-shadow">
          <h3 className="text-text-main font-semibold text-sm">Closed Deals</h3>
          <p className="text-3xl font-bold text-blue-700 mt-2">{closedCount}</p>
        </Link>
        <Link href="/dashboard/today" className="bg-white rounded-lg shadow-sm p-6 border-t-2 border-red-400 hover:shadow-md transition-shadow">
          <h3 className="text-text-main font-semibold text-sm">Pending Tasks</h3>
          <p className="text-3xl font-bold text-danger mt-2">{pendingTasksCount}</p>
        </Link>
      </div>

      <div className="mt-8 bg-white rounded-lg shadow-sm p-6">
        <h3 className="text-lg font-medium text-brand-black mb-4">Quick Actions</h3>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard/today" className="px-4 py-2 bg-brand-gold text-brand-black rounded-md text-sm font-medium hover:bg-gold-hover">
            Go to Today&apos;s Priorities
          </Link>
          <Link href="/dashboard/transactions/new" className="px-4 py-2 bg-brand-black text-white rounded-md text-sm font-medium hover:bg-gray-800">
            New Transaction
          </Link>
          <Link href="/dashboard/contacts" className="px-4 py-2 bg-gray-100 text-gray-800 rounded-md text-sm font-medium hover:bg-gray-200">
            Manage Contacts
          </Link>
        </div>
      </div>
    </div>
  )
}

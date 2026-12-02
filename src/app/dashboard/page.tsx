import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import {
  DashboardClient,
  type DashboardTransaction,
  type DashboardUrgentItem,
  type DashboardRecentLog,
} from '@/components/dashboard/DashboardClient'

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
    .select('org_id, email')
    .eq('auth_id', user.id)
    .single()

  const userName =
    (user.user_metadata?.full_name as string) ||
    profile?.email?.split('@')[0] ||
    user.email?.split('@')[0] ||
    ''

  const now = new Date()
  const todayNY = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const formattedDateNY = now.toLocaleDateString('es-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  if (!profile?.org_id) {
    return (
      <DashboardClient
        userName={userName}
        todayNY={todayNY}
        formattedDateNY={formattedDateNY}
        transactions={[]}
        urgentItems={[]}
        pendingTasksCount={0}
        completedTasksCount={0}
        recentLogs={[]}
        totalContacts={0}
      />
    )
  }

  const in7DaysDate = new Date(now)
  in7DaysDate.setDate(in7DaysDate.getDate() + 7)
  const in7DaysNY = in7DaysDate.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

  const [txRes, tasksRes, datesRes, logsRes, contactsRes] = await Promise.all([
    supabase
      .from('transactions')
      .select(
        'id, property_address, city, state, status, price, commission_tc, emd_amount, financing_type, transaction_side, buyer_names, seller_names, effective_date, inspection_deadline, closing_date, created_at, updated_at, tc_fee_status, tc_fee_payer, tc_fee_invoiced_at, tc_fee_paid_at, lender_last_checkin_at, lender_checkin_status, post_close_review_sent_at, post_close_referral_sent_at, post_close_anniversary_sent_at'
      )
      .eq('org_id', profile.org_id)
      .eq('is_archived', false)
      .order('closing_date', { ascending: true }),

    supabase
      .from('tasks')
      .select(
        'id, title, due_date, status, priority, waiting_on, transaction_id, transactions!inner(id, org_id, is_archived, status, property_address)'
      )
      .eq('transactions.org_id', profile.org_id)
      .eq('transactions.is_archived', false)
      .neq('transactions.status', 'CLOSED')
      .neq('transactions.status', 'CANCELLED'),

    supabase
      .from('transaction_dates')
      .select(
        'id, name, due_date, status, transaction_id, transactions!inner(id, org_id, is_archived, status, property_address)'
      )
      .eq('transactions.org_id', profile.org_id)
      .eq('transactions.is_archived', false)
      .neq('transactions.status', 'CLOSED')
      .neq('transactions.status', 'CANCELLED')
      .in('status', ['PENDING', 'EXTENDED']),

    supabase
      .from('communication_logs')
      .select(
        'id, transaction_id, type, subject, summary, created_at, transactions!inner(id, org_id, property_address)'
      )
      .eq('transactions.org_id', profile.org_id)
      .order('created_at', { ascending: false })
      .limit(8),

    supabase
      .from('contacts')
      .select('*', { count: 'exact', head: true })
      .eq('org_id', profile.org_id),
  ])

  const transactions = (txRes.data || []) as DashboardTransaction[]
  const allTasks = tasksRes.data || []

  let pendingTasksCount = 0
  let completedTasksCount = 0
  const urgentItems: DashboardUrgentItem[] = []

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  allTasks.forEach((t: any) => {
    if (t.status === 'COMPLETED' || t.status === 'DONE' || t.status === 'WAIVED') {
      completedTasksCount++
    } else {
      pendingTasksCount++
      if (t.due_date && t.due_date <= in7DaysNY) {
        urgentItems.push({
          id: `task-${t.id}`,
          kind: 'TASK',
          rawId: t.id,
          transactionId: t.transaction_id,
          address: t.transactions?.property_address || 'Propiedad',
          title: t.title,
          dueDate: t.due_date,
          priority: t.priority,
          waitingOn: t.waiting_on,
        })
      }
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(datesRes.data || []).forEach((d: any) => {
    if (d.due_date && d.due_date <= in7DaysNY) {
      urgentItems.push({
        id: `date-${d.id}`,
        kind: 'DATE',
        rawId: d.id,
        transactionId: d.transaction_id,
        address: d.transactions?.property_address || 'Propiedad',
        title: d.name,
        dueDate: d.due_date,
      })
    }
  })

  urgentItems.sort((a, b) => a.dueDate.localeCompare(b.dueDate))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recentLogs: DashboardRecentLog[] = (logsRes.data || []).map((l: any) => ({
    id: l.id,
    transactionId: l.transaction_id,
    address: l.transactions?.property_address || 'Propiedad',
    type: l.type,
    subject: l.subject,
    summary: l.summary,
    createdAt: l.created_at,
  }))

  return (
    <DashboardClient
      userName={userName}
      todayNY={todayNY}
      formattedDateNY={formattedDateNY}
      transactions={transactions}
      urgentItems={urgentItems}
      pendingTasksCount={pendingTasksCount}
      completedTasksCount={completedTasksCount}
      recentLogs={recentLogs}
      totalContacts={contactsRes.count || 0}
    />
  )
}

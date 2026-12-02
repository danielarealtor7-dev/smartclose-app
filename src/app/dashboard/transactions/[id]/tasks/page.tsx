import { createClient } from '@/utils/supabase/server'
import { TasksClient } from '@/components/tasks/TasksClient'

export default async function TasksPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = await params
  const supabase = await createClient()

  const [{ data: tasks, error }, { data: tx }] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .eq('transaction_id', resolvedParams.id)
      .order('due_date', { ascending: true }),
    supabase
      .from('transactions')
      .select('org_id')
      .eq('id', resolvedParams.id)
      .single(),
  ])

  if (error) {
    return <div className="p-4 text-red-500">Error loading tasks: {error.message}</div>
  }

  let availableTemplates: { id: string; name: string; itemCount: number }[] = []
  if (tx?.org_id) {
    const { data: templates } = await supabase
      .from('task_templates')
      .select('id, name, items:task_template_items(id)')
      .eq('org_id', tx.org_id)
      .order('name', { ascending: true })

    if (templates) {
      availableTemplates = templates.map((t) => ({
        id: t.id,
        name: t.name,
        itemCount: Array.isArray(t.items) ? t.items.length : 0,
      }))
    }
  }

  return (
    <TasksClient
      transactionId={resolvedParams.id}
      initialTasks={tasks || []}
      availableTemplates={availableTemplates}
    />
  )
}


import { createClient } from '@/utils/supabase/server'
import { TemplatesClient } from '@/components/templates/TemplatesClient'

export default async function TemplatesPage() {
  const supabase = await createClient()

  const { data: userData } = await supabase.auth.getUser()
  const { data: profile } = await supabase
    .from('users')
    .select('org_id')
    .eq('auth_id', userData?.user?.id)
    .single()

  let emailTemplates = []
  let taskTemplates = []

  if (profile?.org_id) {
    const [emailRes, taskRes] = await Promise.all([
      supabase
        .from('email_templates')
        .select('*')
        .eq('org_id', profile.org_id)
        .order('created_at'),
      supabase
        .from('task_templates')
        .select('*, items:task_template_items(*)')
        .eq('org_id', profile.org_id)
        .order('created_at'),
    ])

    if (emailRes.data) emailTemplates = emailRes.data
    if (taskRes.data) taskTemplates = taskRes.data
  }

  return (
    <TemplatesClient
      initialEmailTemplates={emailTemplates}
      initialTaskTemplates={taskTemplates}
    />
  )
}

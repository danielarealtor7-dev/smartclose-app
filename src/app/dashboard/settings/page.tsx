import { createClient } from '@/utils/supabase/server'
import Link from 'next/link'
import { Building2, Clock, ShieldCheck, Files, ArrowRight, CheckCircle2 } from 'lucide-react'

export default async function SettingsPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  let orgName = 'SmartClose TC'
  let userRole = 'AGENT'

  if (user) {
    const { data: profile } = await supabase
      .from('users')
      .select('role, org_id, organizations(name)')
      .eq('auth_id', user.id)
      .single()

    if (profile) {
      userRole = profile.role || 'AGENT'
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const org = profile.organizations as any
      if (org?.name) orgName = org.name
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-10">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
          Preferencias del Sistema
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-brand-black tracking-tight mt-0.5">
          Settings
        </h1>
        <p className="mt-1 text-sm text-text-muted">
          Configuración de organización, zona horaria contractual y accesos del equipo.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-gray-200/80 rounded-xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 text-brand-black font-bold text-sm">
            <Building2 className="w-4 h-4 text-brand-gold" />
            <span>Organización y Cuenta</span>
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-gray-500">Organización</dt>
              <dd className="font-semibold text-brand-black">{orgName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Usuario</dt>
              <dd className="font-medium text-gray-800">{user?.email || '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Rol</dt>
              <dd className="font-semibold text-brand-gold">{userRole}</dd>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-gray-200/80 rounded-xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 text-brand-black font-bold text-sm">
            <Clock className="w-4 h-4 text-brand-gold" />
            <span>Reglas Operativas y Calendario</span>
          </div>
          <ul className="space-y-2 text-xs text-gray-600">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Zona horaria contractual: <strong>America/New_York (ET)</strong></span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Cálculo de plazos: <strong>Florida FR/BAR Standard F</strong> (fines de semana + feriados federales)</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Envío de correos: <strong>Solo borradores con revisión humana</strong></span>
            </li>
          </ul>
        </div>
      </div>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          href="/dashboard/templates"
          className="bg-white border border-gray-200/80 hover:border-brand-gold rounded-xl p-5 shadow-2xs flex items-center justify-between transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-amber-50 text-brand-gold">
              <Files className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-brand-black">Email &amp; Task Templates</h3>
              <p className="text-xs text-gray-500">
                Gestiona tus plantillas de correo y checklists automáticos en Templates.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-brand-black" />
        </Link>

        <Link
          href="/dashboard/admin"
          className="bg-white border border-gray-200/80 hover:border-brand-gold rounded-xl p-5 shadow-2xs flex items-center justify-between transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-gray-100 text-brand-black">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-brand-black">Usuarios y Permisos</h3>
              <p className="text-xs text-gray-500">
                Invita miembros del equipo y administra roles en Admin.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-brand-black" />
        </Link>
      </div>
    </div>
  )
}

import { calculateFRBARDeadline, addCalendarDays } from './dates'

export interface ExtractedDateSuggestion {
  key: 'EFFECTIVE_DATE' | 'EMD' | 'INSPECTION' | 'FINANCING' | 'APPRAISAL' | 'CLOSING'
  name: string
  type: string
  dueDate: string
  daysFromEffective?: number
  clauseSource: string
  adjusted: boolean
  adjustmentReason?: string
}

export interface ExtractedTaskSuggestion {
  title: string
  category: string
  dueDate: string
  priority: 'HIGH' | 'MEDIUM' | 'LOW'
  description: string
}

export interface FRBARContractExtraction {
  propertyAddress?: string
  buyerNames?: string
  sellerNames?: string
  price?: number
  emdAmount?: number
  financingType?: 'CONVENTIONAL' | 'FHA' | 'VA' | 'CASH' | 'OTHER'
  effectiveDate?: string
  closingDate?: string
  escrowDays: number
  inspectionDays: number
  loanApprovalDays: number
  dates: ExtractedDateSuggestion[]
  tasks: ExtractedTaskSuggestion[]
  sourceMode: 'FRBAR_PARSER' | 'AI_ASSISTED'
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1, ene: 1, enero: 1,
  feb: 2, february: 2, febrero: 2,
  mar: 3, march: 3, marzo: 3,
  apr: 4, april: 4, abr: 4, abril: 4,
  may: 5, mayo: 5,
  jun: 6, june: 6, junio: 6,
  jul: 7, july: 7, julio: 7,
  aug: 8, august: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, septiembre: 9,
  oct: 10, october: 10, octubre: 10,
  nov: 11, november: 11, noviembre: 11,
  dec: 12, december: 12, dic: 12, diciembre: 12,
}

export function parseContractDateToken(raw?: string | null): string | undefined {
  if (!raw) return undefined
  const s = raw.trim()
  if (!s) return undefined

  // ISO YYYY-MM-DD
  const iso = s.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/)
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  }

  // MM/DD/YYYY or MM-DD-YYYY
  const mdy = s.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/)
  if (mdy) {
    return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`
  }

  // Month DD, YYYY
  const textDate = s.match(/\b([A-Za-z]+)\s+(\d{1,2}),?\s+(20\d{2})\b/)
  if (textDate) {
    const m = MONTH_MAP[textDate[1].toLowerCase()]
    if (m) {
      return `${textDate[3]}-${String(m).padStart(2, '0')}-${textDate[2].padStart(2, '0')}`
    }
  }

  return undefined
}

function extractMoney(text: string, patterns: RegExp[]): number | undefined {
  for (const rx of patterns) {
    const m = text.match(rx)
    if (m && m[1]) {
      const n = Number(m[1].replace(/[^0-9.]/g, ''))
      if (!Number.isNaN(n) && n > 0) return n
    }
  }
  return undefined
}

function extractDays(text: string, patterns: RegExp[], fallback: number): number {
  for (const rx of patterns) {
    const m = text.match(rx)
    if (m && m[1]) {
      const n = Number(m[1])
      if (!Number.isNaN(n) && n >= 0 && n <= 180) return n
    }
  }
  return fallback
}

/**
 * Builds all FR/BAR standard dates and critical TC tasks from core contract parameters.
 * Uses Florida FR/BAR Standard F (Time) for weekend & federal holiday roll-forward.
 */
export function buildFRBARSchedule(params: {
  effectiveDate?: string
  closingDate?: string
  escrowDays?: number
  inspectionDays?: number
  loanApprovalDays?: number
  financingType?: 'CONVENTIONAL' | 'FHA' | 'VA' | 'CASH' | 'OTHER'
}): { dates: ExtractedDateSuggestion[]; tasks: ExtractedTaskSuggestion[] } {
  const dates: ExtractedDateSuggestion[] = []
  const tasks: ExtractedTaskSuggestion[] = []

  const escrowDays = params.escrowDays ?? 3
  const inspectionDays = params.inspectionDays ?? 15
  const loanApprovalDays = params.loanApprovalDays ?? 30
  const isCash = params.financingType === 'CASH'

  if (params.effectiveDate) {
    dates.push({
      key: 'EFFECTIVE_DATE',
      name: 'Effective Date (Día 0)',
      type: 'EFFECTIVE_DATE',
      dueDate: params.effectiveDate,
      daysFromEffective: 0,
      clauseSource: 'FR/BAR Sec. 3(b) — Fecha de aceptación final',
      adjusted: false,
    })

    // 1. Initial Escrow Deposit (EMD)
    const emd = calculateFRBARDeadline(params.effectiveDate, escrowDays)
    dates.push({
      key: 'EMD',
      name: `Initial Escrow Deposit (EMD - ${escrowDays}d)`,
      type: 'EMD',
      dueDate: emd.date,
      daysFromEffective: escrowDays,
      clauseSource: `FR/BAR Sec. 2(a) — ${escrowDays} días calendario desde Effective Date`,
      adjusted: emd.adjusted,
      adjustmentReason: emd.adjustmentReason,
    })

    tasks.push({
      title: 'Enviar instrucciones de Escrow / EMD y verificar recibo',
      category: 'ESCROW',
      dueDate: emd.date,
      priority: 'HIGH',
      description: `Confirmar depósito inicial antes de las 5:00 PM (FR/BAR Sec. 2(a)).`,
    })

    // 2. Inspection Period
    const insp = calculateFRBARDeadline(params.effectiveDate, inspectionDays)
    dates.push({
      key: 'INSPECTION',
      name: `Inspection Period Deadline (${inspectionDays}d)`,
      type: 'INSPECTION',
      dueDate: insp.date,
      daysFromEffective: inspectionDays,
      clauseSource: `FR/BAR Sec. 12(a) — ${inspectionDays} días calendario`,
      adjusted: insp.adjusted,
      adjustmentReason: insp.adjustmentReason,
    })

    tasks.push({
      title: 'Coordinar Home Inspection & 4-Point / Wind Mitigation',
      category: 'INSPECTION',
      dueDate: addCalendarDays(params.effectiveDate, Math.max(1, Math.min(3, inspectionDays - 2))),
      priority: 'HIGH',
      description: 'Agendar inspección física lo antes posible dentro del período de inspección.',
    })
    tasks.push({
      title: 'Revisar reporte de inspección y negociar créditos/reparaciones',
      category: 'INSPECTION',
      dueDate: insp.date,
      priority: 'HIGH',
      description: `Último día para cancelar o solicitar créditos bajo Sec. 12(a).`,
    })

    // 3. Financing & Appraisal (if not CASH)
    if (!isCash) {
      const appraisalDays = Math.min(21, Math.max(10, loanApprovalDays - 7))
      const appr = calculateFRBARDeadline(params.effectiveDate, appraisalDays)
      dates.push({
        key: 'APPRAISAL',
        name: `Appraisal Target (${appraisalDays}d)`,
        type: 'CUSTOM',
        dueDate: appr.date,
        daysFromEffective: appraisalDays,
        clauseSource: `Control operativo TC — previo a Loan Approval`,
        adjusted: appr.adjusted,
        adjustmentReason: appr.adjustmentReason,
      })

      const loan = calculateFRBARDeadline(params.effectiveDate, loanApprovalDays)
      dates.push({
        key: 'FINANCING',
        name: `Loan Approval / Financing Contingency (${loanApprovalDays}d)`,
        type: 'CUSTOM',
        dueDate: loan.date,
        daysFromEffective: loanApprovalDays,
        clauseSource: `FR/BAR Sec. 8(b) — ${loanApprovalDays} días calendario`,
        adjusted: loan.adjusted,
        adjustmentReason: loan.adjustmentReason,
      })

      tasks.push({
        title: 'Solicitar paquete al Lender y confirmar orden de Appraisal',
        category: 'FINANCING',
        dueDate: addCalendarDays(params.effectiveDate, 5),
        priority: 'HIGH',
        description: 'Verificar aplicación hipotecaria (Sec. 8(b) dentro de 5 días) y pago del appraisal.',
      })
      tasks.push({
        title: 'Confirmar Appraisal recibido y revisar valor tasado',
        category: 'FINANCING',
        dueDate: appr.date,
        priority: 'MEDIUM',
        description: 'Dar seguimiento al Loan Officer sobre el resultado del appraisal.',
      })
      tasks.push({
        title: 'Obtener Loan Commitment / Loan Approval por escrito',
        category: 'FINANCING',
        dueDate: loan.date,
        priority: 'HIGH',
        description: 'Fecha límite de contingencia de financiamiento (Sec. 8(b)).',
      })
    }

    // 4. Title & Seller Disclosures
    tasks.push({
      title: 'Abrir orden de Título y enviar contrato ejecutado a Title/Escrow',
      category: 'TITLE',
      dueDate: addCalendarDays(params.effectiveDate, 1),
      priority: 'HIGH',
      description: 'Enviar contrato firmado + Seller Disclosure + contacto de todas las partes.',
    })
  }

  if (params.closingDate) {
    dates.push({
      key: 'CLOSING',
      name: 'Closing Date',
      type: 'CLOSING',
      dueDate: params.closingDate,
      clauseSource: 'FR/BAR Sec. 4 — Fecha de cierre contractual',
      adjusted: false,
    })

    tasks.push({
      title: 'Verificar Closing Disclosure (CD) firmado (3 días antes del cierre)',
      category: 'CLOSING',
      dueDate: addCalendarDays(params.closingDate, -3),
      priority: 'HIGH',
      description: 'Regla TRID: confirmar recepción y firma del CD con 3 días hábiles de antelación.',
    })
    tasks.push({
      title: 'Coordinar Final Walk-Through y confirmar logística de cierre',
      category: 'CLOSING',
      dueDate: addCalendarDays(params.closingDate, -1),
      priority: 'HIGH',
      description: 'Confirmar hora de cierre, lugar, ID requerido y wire instructions verificadas.',
    })
  }

  return { dates, tasks }
}

/**
 * Parses raw text extracted from a Florida FR/BAR Residential Contract PDF.
 */
export function parseFRBARContractText(rawText: string): FRBARContractExtraction {
  const text = rawText.replace(/\r/g, '\n')

  const effectiveMatch = text.match(
    /(?:Effective\s*Date|Date\s*of\s*Contract|Fecha\s*Efectiva)[^:\n]{0,40}[:\s]+([A-Za-z]+\s+\d{1,2},?\s+20\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|20\d{2}-\d{1,2}-\d{1,2})/i
  )
  const closingMatch = text.match(
    /(?:Closing\s*Date|Date\s*of\s*Closing|Fecha\s*de\s*Cierre)[^:\n]{0,40}[:\s]+([A-Za-z]+\s+\d{1,2},?\s+20\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|20\d{2}-\d{1,2}-\d{1,2})/i
  )

  const buyerMatch = text.match(/(?:Buyer\(s\)|Buyer)\s*[:\-]\s*([^\n]{2,80})/i)
  const sellerMatch = text.match(/(?:Seller\(s\)|Seller)\s*[:\-]\s*([^\n]{2,80})/i)
  const addressMatch = text.match(
    /(?:Property\s*Address|Street\s*Address|Real\s*Property\s*Location)\s*[:\-]\s*([^\n]{5,110})/i
  )

  const price = extractMoney(text, [
    /(?:Purchase\s*Price|Sales\s*Price)[^$\n]{0,30}\$\s*([\d,]+(?:\.\d{2})?)/i,
    /PURCHASE\s*PRICE[^\d\n]{0,20}([\d,]+(?:\.\d{2})?)/i,
  ])

  const emdAmount = extractMoney(text, [
    /(?:Initial\s*deposit|Earnest\s*Money|Escrow\s*Deposit)[^$\n]{0,45}\$\s*([\d,]+(?:\.\d{2})?)/i,
  ])

  const escrowDays = extractDays(
    text,
    [
      /(?:Initial\s*deposit|Escrow)[^.\n]{0,80}within\s+(\d{1,2})\s+days/i,
      /(\d{1,2})\s+days\s+(?:after|from)\s+Effective\s+Date[^.\n]{0,60}(?:deposit|escrow)/i,
    ],
    3
  )

  const inspectionDays = extractDays(
    text,
    [
      /(?:Inspection\s*Period)[^.\n]{0,80}?(\d{1,2})\s+days/i,
      /within\s+(\d{1,2})\s+days\s+\(if\s+left\s+blank,\s*then\s*15\)/i,
    ],
    15
  )

  const loanApprovalDays = extractDays(
    text,
    [
      /(?:Loan\s*Approval\s*Period|Financing)[^.\n]{0,80}?(\d{1,2})\s+days/i,
      /within\s+(\d{1,2})\s+days\s+\(if\s+left\s+blank,\s*then\s*30\)/i,
    ],
    30
  )

  let financingType: FRBARContractExtraction['financingType'] = 'CONVENTIONAL'
  if (/\bCASH\b/i.test(text) && !/contingent\s+upon\s+financing/i.test(text)) {
    financingType = 'CASH'
  } else if (/\bFHA\b/i.test(text)) {
    financingType = 'FHA'
  } else if (/\bVA\b/i.test(text)) {
    financingType = 'VA'
  }

  const effectiveDate = parseContractDateToken(effectiveMatch?.[1])
  const closingDate = parseContractDateToken(closingMatch?.[1])

  const schedule = buildFRBARSchedule({
    effectiveDate,
    closingDate,
    escrowDays,
    inspectionDays,
    loanApprovalDays,
    financingType,
  })

  return {
    propertyAddress: addressMatch?.[1]?.trim(),
    buyerNames: buyerMatch?.[1]?.trim(),
    sellerNames: sellerMatch?.[1]?.trim(),
    price,
    emdAmount,
    financingType,
    effectiveDate,
    closingDate,
    escrowDays,
    inspectionDays,
    loanApprovalDays,
    dates: schedule.dates,
    tasks: schedule.tasks,
    sourceMode: 'FRBAR_PARSER',
  }
}

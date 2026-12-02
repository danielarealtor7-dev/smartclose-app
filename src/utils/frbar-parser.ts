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
  city?: string
  state?: string
  zipCode?: string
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

const LEGAL_NOISE_REGEX =
  /\b(documentary|stamp|taxes|recording|surtax|shall\s+pay|to\s+be\s+paid|fees|attorney|broker|escrow\s+agent|check\s+one|if\s+left\s+blank|other|n\/a|none|page\s+\d+)\b/i

function cleanPartyCandidate(raw?: string | null): string | undefined {
  if (!raw) return undefined
  const cleaned = raw
    .replace(/^\d{1,3}\s*[•·*]?\s*/, '')
    .replace(/\(?"(?:Seller|Buyer)"?\)?/gi, '')
    .replace(/^[:\-\s*]+|[:\-\s*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned || cleaned.length < 2) return undefined
  if (LEGAL_NOISE_REGEX.test(cleaned)) return undefined
  if (/^\d+$/.test(cleaned)) return undefined
  return cleaned
}

function splitCityStateZip(raw?: string | null): {
  address?: string
  city?: string
  state?: string
  zipCode?: string
} {
  if (!raw) return {}
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  // Pattern: "714 West 116th Avenue, Tampa, FL 33612" or "714 W 116th Ave, Tampa FL 33612"
  const m = cleaned.match(/^(.+?),\s*([A-Za-z\s.-]+?)[,\s]+([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/)
  if (m) {
    return {
      address: m[1].trim(),
      city: m[2].trim(),
      state: m[3].trim(),
      zipCode: m[4].slice(0, 5),
    }
  }
  return { address: cleaned }
}

/**
 * Parses raw text extracted from a Florida FR/BAR Residential Contract PDF.
 */
export function parseFRBARContractText(rawText: string): FRBARContractExtraction {
  // Remove leading FR/BAR line numbers (e.g. "146 • ") at the start of lines
  const normalizedLines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\s*\d{1,3}\s*[•·*]?\s*/, '').trim())
    .filter(Boolean)

  const text = normalizedLines.join('\n')
  const flatText = normalizedLines.join(' ')

  // 1. Parties (FR/BAR Sec. 1 "PARTIES: <Seller> ("Seller") and <Buyer> ("Buyer")")
  let sellerNames: string | undefined
  let buyerNames: string | undefined

  const partiesBlock = flatText.match(
    /PARTIES\s*[:\-]?\s*(.+?)\s*\(\s*["“]?Seller["”]?\s*\)\s*and\s+(.+?)\s*\(\s*["“]?Buyer["”]?\s*\)/i
  )
  if (partiesBlock) {
    sellerNames = cleanPartyCandidate(partiesBlock[1])
    buyerNames = cleanPartyCandidate(partiesBlock[2])
  }

  if (!buyerNames) {
    const buyerMatches = Array.from(text.matchAll(/(?:^|\n)\s*(?:Buyer\(s\)|Buyer)\s*[:\-]\s*([^\n]{2,80})/gi))
    for (const m of buyerMatches) {
      const cand = cleanPartyCandidate(m[1])
      if (cand) {
        buyerNames = cand
        break
      }
    }
  }

  if (!sellerNames) {
    const sellerMatches = Array.from(text.matchAll(/(?:^|\n)\s*(?:Seller\(s\)|Seller)\s*[:\-]\s*([^\n]{2,80})/gi))
    for (const m of sellerMatches) {
      const cand = cleanPartyCandidate(m[1])
      if (cand) {
        sellerNames = cand
        break
      }
    }
  }

  // 2. Property Address (FR/BAR Sec. 1(a) Street address, city, zip)
  const addrCandidates = [
    text.match(/Street\s+address,\s*city,\s*zip\s*[:\-]\s*([^\n]{5,120})/i)?.[1],
    flatText.match(/Street\s+address,\s*city,\s*zip\s*[:\-]\s*(.{5,120}?)(?=\s+(?:\(b\)|Located\s+in|Real\s+Property))/i)?.[1],
    text.match(/(?:Property\s*Address|Street\s*Address|Real\s*Property\s*Location)\s*[:\-]\s*([^\n]{5,120})/i)?.[1],
  ].filter(Boolean) as string[]

  const rawAddress = addrCandidates.find((a) => !/located\s+in/i.test(a))
  const parsedAddr = splitCityStateZip(rawAddress)

  // 3. Dates (Effective Date & Closing Date)
  const dateTokenRegex = /([A-Za-z]+\s+\d{1,2},?\s+20\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|20\d{2}-\d{1,2}-\d{1,2})/
  const effectiveMatch =
    text.match(new RegExp(`(?:Effective\\s*Date|Date\\s*of\\s*Contract|Fecha\\s*Efectiva)[^:\\n]{0,40}[:\\s]+${dateTokenRegex.source}`, 'i')) ||
    flatText.match(new RegExp(`Effective\\s*Date\\s*(?:is|:)?\\s*${dateTokenRegex.source}`, 'i'))

  const closingMatch =
    text.match(new RegExp(`(?:Closing\\s*Date|Date\\s*of\\s*Closing|Fecha\\s*de\\s*Cierre)[^:\\n]{0,40}[:\\s]+${dateTokenRegex.source}`, 'i')) ||
    flatText.match(new RegExp(`Closing\\s*shall\\s*occur\\s*on\\s*(?:or\\s*before\\s*)?${dateTokenRegex.source}`, 'i')) ||
    flatText.match(new RegExp(`Closing\\s*Date[^.]{0,50}?on\\s*(?:or\\s*before\\s*)?${dateTokenRegex.source}`, 'i'))

  // 4. Financials (Purchase Price & Initial Deposit / EMD)
  const price = extractMoney(text, [
    /(?:Purchase\s*Price|Sales\s*Price)[^$\n]{0,45}\$\s*([\d,]+(?:\.\d{2})?)/i,
    /PURCHASE\s*PRICE[^\d\n]{0,30}\$?\s*([\d,]+(?:\.\d{2})?)/i,
  ])

  const emdAmount = extractMoney(text, [
    /(?:Initial\s*deposit|Earnest\s*Money|Escrow\s*Deposit)[^$\n]{0,70}\$\s*([\d,]+(?:\.\d{2})?)/i,
  ])

  const escrowDays = extractDays(
    flatText,
    [
      /(?:Initial\s*deposit|Escrow)[^.]{0,90}within\s+(\d{1,2})\s+days/i,
      /(\d{1,2})\s+days\s+(?:after|from)\s+Effective\s+Date[^.]{0,60}(?:deposit|escrow)/i,
    ],
    3
  )

  const inspectionDays = extractDays(
    flatText,
    [
      /(?:Inspection\s*Period)[^.]{0,90}?(\d{1,2})\s+days/i,
      /within\s+(\d{1,2})\s+days\s+\(if\s+left\s+blank,\s*then\s*15\)/i,
    ],
    15
  )

  const loanApprovalDays = extractDays(
    flatText,
    [
      /(?:Loan\s*Approval\s*Period)[^.]{0,90}?(\d{1,2})\s+days/i,
      /within\s+(\d{1,2})\s+days\s+\(if\s+left\s+blank,\s*then\s*30\)/i,
    ],
    30
  )

  // 5. Financing Type (only treat as CASH if Financing section explicitly says cash or not contingent, avoid matching "cashier's check")
  let financingType: FRBARContractExtraction['financingType'] = 'CONVENTIONAL'
  if (
    /\[?\s*[xX✓]\s*\]?\s*\(a\)\s*Buyer\s+will\s+pay\s+cash/i.test(flatText) ||
    /not\s+contingent\s+upon\s+financing/i.test(flatText) ||
    /\bcash\s+transaction\b/i.test(flatText) ||
    (/\bcash\b/i.test(flatText) && !/contingent\s+upon\s+Buyer\s+obtaining/i.test(flatText) && !/FHA|VA|Conventional/i.test(flatText))
  ) {
    financingType = 'CASH'
  } else if (/\[?\s*[xX✓]\s*\]?\s*FHA\b/i.test(flatText) || /\bFHA\s+financing\b/i.test(flatText)) {
    financingType = 'FHA'
  } else if (/\[?\s*[xX✓]\s*\]?\s*VA\b/i.test(flatText) || /\bVA\s+financing\b/i.test(flatText)) {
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
    propertyAddress: parsedAddr.address,
    city: parsedAddr.city,
    state: parsedAddr.state,
    zipCode: parsedAddr.zipCode,
    buyerNames,
    sellerNames,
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

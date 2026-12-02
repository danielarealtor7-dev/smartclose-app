/**
 * Address & Transaction Validation Utilities
 * Normalizes US street addresses (USPS suffixes, directionals, numbered ordinals, units)
 * to reliably catch duplicate transactions across Excel imports and manual entry.
 */

const DIRECTIONAL_MAP: Record<string, string> = {
  NORTH: 'N',
  N: 'N',
  SOUTH: 'S',
  S: 'S',
  EAST: 'E',
  E: 'E',
  WEST: 'W',
  W: 'W',
  NORTHEAST: 'NE',
  NE: 'NE',
  NORTHWEST: 'NW',
  NW: 'NW',
  SOUTHEAST: 'SE',
  SE: 'SE',
  SOUTHWEST: 'SW',
  SW: 'SW',
}

const STREET_SUFFIX_MAP: Record<string, string> = {
  AVENUE: 'AVE',
  AVEN: 'AVE',
  AV: 'AVE',
  AVE: 'AVE',
  STREET: 'ST',
  STR: 'ST',
  ST: 'ST',
  BOULEVARD: 'BLVD',
  BOUL: 'BLVD',
  BLVD: 'BLVD',
  DRIVE: 'DR',
  DRIV: 'DR',
  DR: 'DR',
  ROAD: 'RD',
  RD: 'RD',
  LANE: 'LN',
  LN: 'LN',
  COURT: 'CT',
  CRT: 'CT',
  CT: 'CT',
  CIRCLE: 'CIR',
  CIRC: 'CIR',
  CIR: 'CIR',
  PLACE: 'PL',
  PL: 'PL',
  TERRACE: 'TER',
  TERR: 'TER',
  TER: 'TER',
  PARKWAY: 'PKWY',
  PKY: 'PKWY',
  PKWY: 'PKWY',
  HIGHWAY: 'HWY',
  HWY: 'HWY',
  TRAIL: 'TRL',
  TRL: 'TRL',
  WAY: 'WAY',
  WY: 'WAY',
  LOOP: 'LOOP',
  MANOR: 'MNR',
  MNR: 'MNR',
  COVE: 'CV',
  CV: 'CV',
  POINT: 'PT',
  PT: 'PT',
}

const UNIT_DESIGNATOR_MAP: Record<string, string> = {
  APARTMENT: 'UNIT',
  APT: 'UNIT',
  SUITE: 'UNIT',
  STE: 'UNIT',
  UNIT: 'UNIT',
  PH: 'PH',
  PENTHOUSE: 'PH',
}

/**
 * Normalizes a US property street address into a canonical comparison key.
 * Example:
 *   "714 West 116th Avenue, Tampa, FL 33612" -> "714 W 116 AVE"
 *   "714 w. 116th ave"                       -> "714 W 116 AVE"
 *   "714 W 116th"                            -> "714 W 116"
 */
export function normalizeAddress(raw?: string | null): string {
  if (!raw) return ''

  // Keep street line portion before city/state comma if present (unless comma precedes Apt/Unit/Suite)
  const parts = raw.split(',')
  let streetPart = parts[0] || ''
  if (parts.length > 1) {
    const secondPart = parts[1].trim().toUpperCase()
    if (/^(APT|APARTMENT|UNIT|STE|SUITE|#)\b/.test(secondPart)) {
      streetPart = `${streetPart} ${secondPart}`
    }
  }

  const cleaned = streetPart
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/#/g, ' UNIT ')
    .replace(/[.,;:'"()]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!cleaned) return ''

  const tokens = cleaned.split(' ').map((token, idx) => {
    // Strip ordinal suffixes from numbered streets (e.g. 116TH -> 116, 1ST -> 1, 2ND -> 2, 3RD -> 3)
    const ordinalMatch = token.match(/^(\d+)(ST|ND|RD|TH)$/)
    if (ordinalMatch) {
      return ordinalMatch[1]
    }
    if (DIRECTIONAL_MAP[token]) {
      return DIRECTIONAL_MAP[token]
    }
    // Avoid turning house number/first word into suffix, only map suffixes after house number
    if (idx > 0 && STREET_SUFFIX_MAP[token]) {
      return STREET_SUFFIX_MAP[token]
    }
    if (idx > 0 && UNIT_DESIGNATOR_MAP[token]) {
      return UNIT_DESIGNATOR_MAP[token]
    }
    return token
  })

  return tokens.join(' ')
}

/**
 * Strips trailing street suffix (AVE, ST, DR, etc.) to catch cases like "714 W 116th" vs "714 W 116th Ave".
 */
export function getAddressBaseWithoutSuffix(normalizedAddr: string): string {
  if (!normalizedAddr) return ''
  const tokens = normalizedAddr.split(' ')
  if (tokens.length >= 3) {
    const last = tokens[tokens.length - 1]
    if (Object.values(STREET_SUFFIX_MAP).includes(last)) {
      return tokens.slice(0, -1).join(' ')
    }
  }
  return normalizedAddr
}

export function normalizeBuyerName(raw?: string | null): string {
  if (!raw) return ''
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\b(AND|Y)\b/g, ' ')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buyersOverlap(a?: string | null, b?: string | null): boolean {
  const normA = normalizeBuyerName(a)
  const normB = normalizeBuyerName(b)
  if (!normA || !normB) return false
  if (normA === normB) return true

  const tokensA = normA.split(' ').filter((t) => t.length > 2)
  const tokensB = new Set(normB.split(' ').filter((t) => t.length > 2))
  if (tokensA.length === 0 || tokensB.size === 0) return false

  const shared = tokensA.filter((t) => tokensB.has(t))
  return shared.length >= Math.min(2, tokensA.length)
}

export interface DuplicateCandidateInput {
  property_address?: string | null
  buyer_names?: string | null
  closing_date?: string | null
}

export interface ExistingTransactionRef {
  id: string
  property_address?: string | null
  buyer_names?: string | null
  closing_date?: string | null
  effective_date?: string | null
  status?: string | null
}

export interface DuplicateMatchResult {
  isDuplicate: boolean
  confidence: 'EXACT' | 'HIGH' | 'NONE'
  matchedTransaction?: ExistingTransactionRef
  reason?: string
}

export function findDuplicateTransaction(
  candidate: DuplicateCandidateInput,
  existingList: ExistingTransactionRef[],
  excludeId?: string
): DuplicateMatchResult {
  const candNorm = normalizeAddress(candidate.property_address)
  if (!candNorm) return { isDuplicate: false, confidence: 'NONE' }

  const candBase = getAddressBaseWithoutSuffix(candNorm)

  for (const tx of existingList) {
    if (excludeId && tx.id === excludeId) continue
    if (tx.status === 'CANCELLED') continue

    const txNorm = normalizeAddress(tx.property_address)
    if (!txNorm) continue
    const txBase = getAddressBaseWithoutSuffix(txNorm)

    const exactStreetMatch = candNorm === txNorm
    const baseStreetMatch =
      !exactStreetMatch &&
      candBase.length >= 5 &&
      candBase === txBase &&
      /^\d+/.test(candBase)

    if (exactStreetMatch || baseStreetMatch) {
      const sameClosing =
        Boolean(candidate.closing_date) &&
        Boolean(tx.closing_date) &&
        candidate.closing_date === tx.closing_date
      const sameBuyer = buyersOverlap(candidate.buyer_names, tx.buyer_names)

      if (sameClosing && sameBuyer) {
        return {
          isDuplicate: true,
          confidence: 'EXACT',
          matchedTransaction: tx,
          reason: `Coincide dirección (${tx.property_address}), comprador (${tx.buyer_names}) y fecha de cierre (${tx.closing_date}).`,
        }
      }

      if (sameClosing || sameBuyer) {
        return {
          isDuplicate: true,
          confidence: 'EXACT',
          matchedTransaction: tx,
          reason: `Coincide dirección normalizada con "${tx.property_address}"${sameBuyer ? ` y cliente (${tx.buyer_names})` : ''}${sameClosing ? ` y cierre (${tx.closing_date})` : ''}.`,
        }
      }

      return {
        isDuplicate: true,
        confidence: 'HIGH',
        matchedTransaction: tx,
        reason: `Ya existe un expediente registrado en "${tx.property_address}" (Estado: ${tx.status || 'ACTIVE'}).`,
      }
    }
  }

  return { isDuplicate: false, confidence: 'NONE' }
}

export interface CompletenessCheck {
  isComplete: boolean
  missingFields: string[]
}

/**
 * Validates required fields before a transaction can be activated (ACTIVE)
 * and counted in financial/pipeline metrics:
 *   1. Purchase Price > 0
 *   2. Closing Date present
 *   3. TC Commission (commission_tc) specified (>= 0, not null/empty)
 */
export function checkTransactionCompleteness(tx: {
  price?: unknown
  closing_date?: unknown
  commission_tc?: unknown
}): CompletenessCheck {
  const missing: string[] = []

  const numPrice = tx.price === null || tx.price === undefined || tx.price === '' ? NaN : Number(tx.price)
  if (Number.isNaN(numPrice) || numPrice <= 0) {
    missing.push('Precio de compra (Purchase Price)')
  }

  const closingStr = typeof tx.closing_date === 'string' ? tx.closing_date.trim() : ''
  if (!closingStr) {
    missing.push('Fecha de cierre (Closing Date)')
  }

  const hasCommission =
    tx.commission_tc !== null &&
    tx.commission_tc !== undefined &&
    String(tx.commission_tc).trim() !== '' &&
    !Number.isNaN(Number(tx.commission_tc)) &&
    Number(tx.commission_tc) >= 0

  if (!hasCommission) {
    missing.push('Tarifa del TC (TC Commission)')
  }

  return {
    isComplete: missing.length === 0,
    missingFields: missing,
  }
}

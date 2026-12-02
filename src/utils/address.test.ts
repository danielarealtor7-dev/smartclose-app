import { describe, expect, test } from 'vitest'
import {
  normalizeAddress,
  findDuplicateTransaction,
  checkTransactionCompleteness,
} from './address'

describe('Address Normalization & Duplicate Detection', () => {
  test('normalizes street directionals, suffixes, punctuation, and ordinals (714 W 116th case)', () => {
    expect(normalizeAddress('714 W 116th Ave')).toBe('714 W 116 AVE')
    expect(normalizeAddress('714 West 116th Avenue')).toBe('714 W 116 AVE')
    expect(normalizeAddress('714 w. 116th ave., Tampa, FL 33612')).toBe('714 W 116 AVE')
  })

  test('detects duplicate even when street suffix is omitted on one record (714 W 116th vs 714 W 116th Ave)', () => {
    const existing = [
      {
        id: 'tx-1',
        property_address: '714 W 116th Avenue',
        buyer_names: 'Juan Perez',
        closing_date: '2026-12-15',
        status: 'ACTIVE',
      },
    ]

    const match = findDuplicateTransaction(
      {
        property_address: '714 West 116th',
        buyer_names: 'Juan Perez',
        closing_date: '2026-12-15',
      },
      existing
    )

    expect(match.isDuplicate).toBe(true)
    expect(match.confidence).toBe('EXACT')
    expect(match.matchedTransaction?.id).toBe('tx-1')
  })

  test('standardizes apartment/suite units consistently', () => {
    expect(normalizeAddress('1200 Brickell Bay Dr, Apt 402')).toBe('1200 BRICKELL BAY DR UNIT 402')
    expect(normalizeAddress('1200 Brickell Bay Drive #402')).toBe('1200 BRICKELL BAY DR UNIT 402')
  })

  test('validates required fields before activating a transaction', () => {
    const incomplete = checkTransactionCompleteness({
      price: 0,
      closing_date: '',
      commission_tc: null,
    })
    expect(incomplete.isComplete).toBe(false)
    expect(incomplete.missingFields).toHaveLength(3)

    const complete = checkTransactionCompleteness({
      price: 385000,
      closing_date: '2026-12-20',
      commission_tc: 395,
    })
    expect(complete.isComplete).toBe(true)
    expect(complete.missingFields).toHaveLength(0)
  })
})

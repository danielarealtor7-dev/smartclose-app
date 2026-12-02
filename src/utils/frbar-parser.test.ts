import { describe, expect, test } from 'vitest'
import { parseFRBARContractText, buildFRBARSchedule } from './frbar-parser'

describe('Florida FR/BAR Contract Parser & Schedule Builder', () => {
  test('extracts key fields and applies FR/BAR Standard F calendar rules', () => {
    const sampleText = `
      "AS IS" Residential Contract For Sale And Purchase
      Seller: Maria Elena Gomez
      Buyer: Carlos Andres Perez
      Property Address: 714 West 116th Avenue, Tampa, FL 33612
      Purchase Price: $425,000.00
      Initial deposit to be held in escrow in the amount of $10,000.00 within 3 days after Effective Date.
      Effective Date: October 2, 2026
      Inspection Period: 10 days after Effective Date.
      Loan Approval Period: 30 days after Effective Date. FHA financing.
      Closing Date: November 16, 2026
    `

    const result = parseFRBARContractText(sampleText)

    expect(result.buyerNames).toBe('Carlos Andres Perez')
    expect(result.sellerNames).toBe('Maria Elena Gomez')
    expect(result.propertyAddress).toBe('714 West 116th Avenue, Tampa, FL 33612')
    expect(result.price).toBe(425000)
    expect(result.emdAmount).toBe(10000)
    expect(result.financingType).toBe('FHA')
    expect(result.effectiveDate).toBe('2026-10-02')
    expect(result.closingDate).toBe('2026-11-16')

    const insp = result.dates.find((d) => d.key === 'INSPECTION')
    // Oct 2 + 10 = Oct 12 (Columbus Day!) -> rolls forward to Oct 13
    expect(insp?.dueDate).toBe('2026-10-13')
    expect(insp?.adjusted).toBe(true)

    // Should generate actionable tasks with dates so Tareas Activas is never 0
    expect(result.tasks.length).toBeGreaterThanOrEqual(6)
    expect(result.tasks.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate))).toBe(true)
  })

  test('skips financing and appraisal tasks for CASH contracts', () => {
    const cash = buildFRBARSchedule({
      effectiveDate: '2026-12-01',
      closingDate: '2026-12-22',
      financingType: 'CASH',
    })

    expect(cash.dates.find((d) => d.key === 'FINANCING')).toBeUndefined()
    expect(cash.dates.find((d) => d.key === 'APPRAISAL')).toBeUndefined()
    expect(cash.dates.find((d) => d.key === 'EMD')).toBeDefined()
    expect(cash.dates.find((d) => d.key === 'INSPECTION')).toBeDefined()
    expect(cash.dates.find((d) => d.key === 'CLOSING')).toBeDefined()
  })
})

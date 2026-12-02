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
    expect(result.propertyAddress).toBe('714 West 116th Avenue')
    expect(result.city).toBe('Tampa')
    expect(result.state).toBe('FL')
    expect(result.zipCode).toBe('33612')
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

  test('ignores FR/BAR Section 9 legal cost lines (136/146) and parses official PARTIES and address', () => {
    const officialText = `
      1 PARTIES: Roberto Carlos Silva ("Seller")
      2 and Ana Maria Lopez ("Buyer"),
      7 1. DESCRIPTION OF PROPERTY:
      8 (a) Street address, city, zip: 714 West 116th Avenue, Tampa, FL 33612
      25 2. PURCHASE PRICE (U.S. currency): $ 395,000.00
      26 (a) Initial deposit to be held in escrow: $ 5,000.00
      50 4. CLOSING; OCCUPANCY: Closing shall occur on December 18, 2026
      135 (a) COSTS TO BE PAID BY SELLER:
      136 • Documentary stamp taxes and surtax on deed, if any
      145 (b) COSTS TO BE PAID BY BUYER:
      146 • Taxes and recording fees on notes and mortgages
      Seller: 136 • Documentary stamp taxes and surtax on deed
      Buyer: 146 • Taxes and recording fees on notes and mortgages
    `

    const parsed = parseFRBARContractText(officialText)
    expect(parsed.sellerNames).toBe('Roberto Carlos Silva')
    expect(parsed.buyerNames).toBe('Ana Maria Lopez')
    expect(parsed.propertyAddress).toBe('714 West 116th Avenue')
    expect(parsed.city).toBe('Tampa')
    expect(parsed.state).toBe('FL')
    expect(parsed.zipCode).toBe('33612')
    expect(parsed.price).toBe(395000)
    expect(parsed.emdAmount).toBe(5000)
    expect(parsed.closingDate).toBe('2026-12-18')
    expect(parsed.financingType).toBe('CONVENTIONAL')
  })
})

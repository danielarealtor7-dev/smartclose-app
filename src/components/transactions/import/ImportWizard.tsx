'use client'

import { useState } from 'react'
import * as XLSX from 'xlsx'
import Link from 'next/link'
import { processImportBatch, previewImportBatch } from '@/app/actions/import'
import { UploadCloud, CheckCircle, AlertTriangle, XCircle, Info, ChevronRight, ChevronLeft, Loader2, ExternalLink } from 'lucide-react'
import { useRouter } from 'next/navigation'

type ImportStep = 'upload' | 'mapping' | 'preview' | 'result'

type RowClassification = 'New' | 'Possible Duplicate' | 'Changed' | 'Invalid' | 'Ignored'

interface ProcessedRow {
  index: number
  clientName?: string
  propertyAddress?: string
  effectiveDay?: string
  closingDay?: string
  price?: number | null
  commissionTc?: number | null
  raw: Record<string, unknown>
  classification: RowClassification
  matchedTransactionId?: string
  reason?: string
}

function parseCurrencyNumber(raw?: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null
  const cleaned = String(raw).replace(/[^0-9.-]/g, '').trim()
  if (!cleaned) return null
  const num = Number(cleaned)
  return Number.isNaN(num) ? null : num
}

export function ImportWizard() {
  const router = useRouter()
  const [step, setStep] = useState<ImportStep>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [worksheetName, setWorksheetName] = useState<string>('')
  const [worksheets, setWorksheets] = useState<string[]>([])
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [defaultYear, setDefaultYear] = useState<string>(new Date().getFullYear().toString())
  
  const [processedRows, setProcessedRows] = useState<ProcessedRow[]>([])
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set())
  
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [result, setResult] = useState<{success: boolean; count: number; draftCount?: number; error?: string} | null>(null)

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploaded = e.target.files?.[0]
    if (!uploaded) return

    setFile(uploaded)
    const reader = new FileReader()
    reader.onload = (evt) => {
      const bstr = evt.target?.result
      const wb = XLSX.read(bstr, { type: 'binary' })
      setWorkbook(wb)
      setWorksheets(wb.SheetNames)
      setWorksheetName(wb.SheetNames[0])
      setStep('mapping')
    }
    reader.readAsBinaryString(uploaded)
  }

  const processData = async () => {
    if (!workbook || !worksheetName) return
    setIsPreviewing(true)

    try {
      const ws = workbook.Sheets[worksheetName]
      const data = XLSX.utils.sheet_to_json(ws, { raw: false }) 

      const basicParsed: ProcessedRow[] = []
      
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data.forEach((row: any, index: number) => {
        const clientName = (row['CLIENT NAME'] || row['BUYER'] || row['BUYER NAME'])?.toString().trim()
        const propertyAddress = (row['PROPERTY ADDRESS'] || row['ADDRESS'])?.toString().trim()
        
        let effectiveDay = (row['EFFECTIVE DAY'] || row['EFFECTIVE DATE'])?.toString().trim()
        let closingDay = (row['CLOSING DAY'] || row['CLOSING DATE'])?.toString().trim()

        const price = parseCurrencyNumber(row['PRICE'] ?? row['PURCHASE PRICE'] ?? row['SALE PRICE'])
        const commissionTc = parseCurrencyNumber(row['TC FEE'] ?? row['TC COMMISSION'] ?? row['COMMISSION'])

        const fixDate = (dateStr?: string) => {
          if (!dateStr) return undefined
          if (!/\d{4}$/.test(dateStr) && !/^\d{4}/.test(dateStr)) {
            return `${dateStr}/${defaultYear}`
          }
          return dateStr
        }

        effectiveDay = fixDate(effectiveDay)
        closingDay = fixDate(closingDay)

        basicParsed.push({
          index,
          clientName,
          propertyAddress,
          effectiveDay,
          closingDay,
          price,
          commissionTc,
          raw: row,
          classification: 'New'
        })
      })

      // Send to server to preview/check duplicates with USPS address normalizer
      const previewData = basicParsed.map(r => ({
        index: r.index,
        clientName: r.clientName,
        propertyAddress: r.propertyAddress,
        effectiveDay: r.effectiveDay,
        closingDay: r.closingDay,
      }))

      const serverResults = await previewImportBatch(previewData)

      // Merge results
      const finalRows = basicParsed.map(r => {
        const sr = serverResults.find((s: Record<string, unknown>) => s.index === r.index) as
          | { classification?: RowClassification; reason?: string; matchedTransactionId?: string }
          | undefined
        let classification: RowClassification = sr?.classification || 'New'
        let reason = sr?.reason || ''
        const matchedTransactionId = sr?.matchedTransactionId

        if (classification !== 'Ignored') {
          const tasks = ['EBBA', 'CONTRACT', 'FHA/VA', 'COMPENSATION', 'ESCROW', 'LBP DISC', 'FLOOD DISC', 'MLS PROFILE', 'SPD', 'ADDENDUM', 'INSPECTION']
          const hasTrue = tasks.some(t => r.raw[t]?.toString().toLowerCase() === 'true')
          if (!hasTrue && !r.clientName && !r.propertyAddress) {
             classification = 'Ignored'
             reason = 'Fila vacía sin datos válidos'
          }
        }

        return { ...r, classification, reason, matchedTransactionId }
      })

      setProcessedRows(finalRows)

      // CRITICAL SAFETY: Uncheck Possible Duplicates by default so duplicates are NOT imported!
      const validIndices = new Set<number>()
      finalRows.forEach(r => {
        if (
          r.classification !== 'Ignored' &&
          r.classification !== 'Invalid' &&
          r.classification !== 'Possible Duplicate'
        ) {
          validIndices.add(r.index)
        }
      })
      setSelectedRows(validIndices)
      
      setStep('preview')
    } catch (e) {
      console.error(e)
      alert('Error al analizar el archivo Excel. Revisa el formato.')
    } finally {
      setIsPreviewing(false)
    }
  }

  const handleImport = async () => {
    setIsSubmitting(true)
    try {
      const rowsToImport = processedRows
        .filter(r => selectedRows.has(r.index))
        .map(r => ({
          clientName: r.clientName,
          propertyAddress: r.propertyAddress,
          effectiveDay: r.effectiveDay,
          closingDay: r.closingDay,
          price: r.price,
          commissionTc: r.commissionTc,
          realtor: r.raw['REALTOR']?.toString(),
          loanType: r.raw['LOAN TYPE']?.toString(),
          ebba: r.raw['EBBA']?.toString(),
          contract: r.raw['CONTRACT']?.toString(),
          fhaVa: r.raw['FHA/VA']?.toString(),
          compensation: r.raw['COMPENSATION']?.toString(),
          escrow: r.raw['ESCROW']?.toString(),
          lbpDisc: r.raw['LBP DISC']?.toString(),
          floodDisc: r.raw['FLOOD DISC']?.toString(),
          mlsProfile: r.raw['MLS PROFILE']?.toString(),
          spd: r.raw['SPD']?.toString(),
          addendum: r.raw['ADDENDUM']?.toString(),
          inspection: r.raw['INSPECTION']?.toString(),
          importRowNumber: r.index + 2 
        }))

      const response = await processImportBatch({
        filename: file?.name || 'unknown.xlsx',
        worksheet: worksheetName,
        rows: rowsToImport
      })

      setResult({ success: true, count: response.importedCount, draftCount: response.draftCount })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      setResult({ success: false, count: 0, error: err.message })
    } finally {
      setIsSubmitting(false)
      setStep('result')
    }
  }

  const toggleRow = (index: number) => {
    const newSelected = new Set(selectedRows)
    if (newSelected.has(index)) {
      newSelected.delete(index)
    } else {
      newSelected.add(index)
    }
    setSelectedRows(newSelected)
  }

  const duplicateCount = processedRows.filter(r => r.classification === 'Possible Duplicate').length

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      
      <div className="bg-gray-50 border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <h2 className="text-lg font-bold text-brand-black">Import Transactions</h2>
        <div className="flex gap-2 text-sm">
          <span className={`px-2 py-1 rounded ${step === 'upload' ? 'bg-brand-gold text-brand-black font-medium' : 'text-gray-500'}`}>1. Upload</span>
          <span className={`px-2 py-1 rounded ${step === 'mapping' ? 'bg-brand-gold text-brand-black font-medium' : 'text-gray-500'}`}>2. Mapping</span>
          <span className={`px-2 py-1 rounded ${step === 'preview' ? 'bg-brand-gold text-brand-black font-medium' : 'text-gray-500'}`}>3. Preview</span>
        </div>
      </div>

      <div className="p-6">
        
        {step === 'upload' && (
          <div className="text-center py-12 border-2 border-dashed border-gray-300 rounded-xl hover:bg-gray-50 transition-colors relative">
            <UploadCloud className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-brand-black">Upload Transaction Coordinator Excel</h3>
            <p className="text-sm text-text-muted mt-1 mb-6">Select your .xlsx file to begin the import process.</p>
            <input 
              type="file" 
              accept=".xlsx, .xls" 
              onChange={handleFileUpload}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <button className="bg-brand-black text-white px-6 py-2 rounded-lg text-sm font-medium">
              Browse Files
            </button>
          </div>
        )}

        {step === 'mapping' && (
          <div className="max-w-xl mx-auto space-y-6">
            <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg flex items-start gap-3">
              <Info className="w-5 h-5 text-blue-600 mt-0.5" />
              <div className="text-sm text-blue-900">
                <p className="font-semibold mb-1">File Loaded: {file?.name}</p>
                <p>We found {worksheets.length} worksheet(s). Please configure how we should read the data.</p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Select Worksheet</label>
              <select 
                value={worksheetName}
                onChange={e => setWorksheetName(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
              >
                {worksheets.map(ws => <option key={ws} value={ws}>{ws}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-brand-black mb-1">Default Year</label>
              <p className="text-xs text-gray-500 mb-2">If a date is missing the year (e.g. &quot;Sep 15&quot;), we will assume this year.</p>
              <input 
                type="number" 
                value={defaultYear}
                onChange={e => setDefaultYear(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-brand-gold focus:border-brand-gold"
              />
            </div>

            <div className="flex justify-between pt-4">
              <button 
                onClick={() => setStep('upload')}
                disabled={isPreviewing}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>
              <button 
                onClick={processData}
                disabled={isPreviewing}
                className="px-4 py-2 text-sm font-medium bg-brand-gold text-brand-black rounded-lg flex items-center gap-1 hover:bg-gold-hover disabled:opacity-50"
              >
                {isPreviewing ? <><Loader2 className="w-4 h-4 animate-spin"/> Analizando duplicados...</> : <><ChevronRight className="w-4 h-4" /> Preview Data</>}
              </button>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="space-y-4">
            {duplicateCount > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm text-amber-900">
                  <p className="font-bold">
                    Se detectaron {duplicateCount} {duplicateCount === 1 ? 'posible duplicado' : 'posibles duplicados'}
                  </p>
                  <p className="text-xs mt-1 text-amber-800">
                    Las direcciones fueron normalizadas (ej. Ave/Avenue, W/West, espacios) y comparadas con tus expedientes actuales. Las filas duplicadas fueron <strong>desmarcadas automáticamente</strong> para evitar crear expedientes repetidos.
                  </p>
                </div>
              </div>
            )}

            <div className="bg-blue-50/70 border border-blue-200/80 rounded-lg p-3.5 text-xs text-blue-900 flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                Los expedientes importados sin <strong>Precio</strong>, <strong>Fecha de Cierre</strong> o <strong>Tarifa TC</strong> se guardarán automáticamente como <strong>Borrador (DRAFT)</strong> hasta completar sus datos, sin alterar tus métricas financieras.
              </span>
            </div>

            <div className="flex justify-between items-end">
              <div>
                <h3 className="font-bold text-brand-black">Preview Data</h3>
                <p className="text-sm text-gray-600">Revisa las filas antes de confirmar la importación.</p>
              </div>
              <div className="text-sm">
                <span className="font-semibold text-brand-black">{selectedRows.size}</span> de {processedRows.length} filas seleccionadas
              </div>
            </div>

            <div className="border border-gray-200 rounded-lg overflow-x-auto max-h-[60vh]">
              <table className="w-full text-left border-collapse text-sm whitespace-nowrap">
                <thead className="bg-gray-50 sticky top-0 border-b border-gray-200 z-10">
                  <tr>
                    <th className="p-3">Importar</th>
                    <th className="p-3 font-semibold text-gray-700">Fila</th>
                    <th className="p-3 font-semibold text-gray-700">Validación</th>
                    <th className="p-3 font-semibold text-gray-700">Client Name</th>
                    <th className="p-3 font-semibold text-gray-700">Property Address</th>
                    <th className="p-3 font-semibold text-gray-700">Fechas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {processedRows.map(row => (
                    <tr
                      key={row.index}
                      className={
                        row.classification === 'Ignored'
                          ? 'bg-gray-50 opacity-60'
                          : row.classification === 'Possible Duplicate'
                          ? 'bg-amber-50/40 hover:bg-amber-50/70'
                          : 'hover:bg-gray-50'
                      }
                    >
                      <td className="p-3">
                        <input 
                          type="checkbox" 
                          checked={selectedRows.has(row.index)} 
                          onChange={() => toggleRow(row.index)}
                          disabled={row.classification === 'Ignored'}
                        />
                      </td>
                      <td className="p-3 text-gray-500">{row.index + 2}</td>
                      <td className="p-3">
                        {row.classification === 'New' && <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-50 text-green-700 rounded text-xs font-medium"><CheckCircle className="w-3 h-3"/> Nuevo</span>}
                        {row.classification === 'Ignored' && <span className="inline-flex items-center gap-1 px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs"><XCircle className="w-3 h-3"/> Ignorado</span>}
                        {row.classification === 'Possible Duplicate' && (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-100 text-amber-800 rounded text-xs font-semibold">
                              <AlertTriangle className="w-3 h-3"/> Duplicado Detectado
                            </span>
                            {row.matchedTransactionId && (
                              <div>
                                <Link
                                  href={`/dashboard/transactions/${row.matchedTransactionId}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                                >
                                  Ver expediente existente <ExternalLink className="w-3 h-3" />
                                </Link>
                              </div>
                            )}
                          </div>
                        )}
                        {row.classification === 'Changed' && <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 rounded text-xs"><Info className="w-3 h-3"/> Changed</span>}
                        {row.reason && <p className="text-[11px] text-gray-600 mt-1 max-w-xs whitespace-normal">{row.reason}</p>}
                      </td>
                      <td className="p-3">{row.clientName || '-'}</td>
                      <td className="p-3 font-medium text-brand-black">{row.propertyAddress || '-'}</td>
                      <td className="p-3 text-xs text-gray-500">
                        {row.effectiveDay && <div>Eff: {row.effectiveDay}</div>}
                        {row.closingDay && <div>Close: {row.closingDay}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between pt-4">
              <button 
                onClick={() => setStep('mapping')}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>
              <button 
                onClick={handleImport}
                disabled={isSubmitting || selectedRows.size === 0}
                className="px-4 py-2 text-sm font-semibold bg-brand-gold text-brand-black rounded-lg hover:bg-gold-hover disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Importando...' : `Importar ${selectedRows.size} Expedientes`}
              </button>
            </div>
          </div>
        )}

        {step === 'result' && result && (
          <div className="text-center py-12 max-w-lg mx-auto">
            {result.success ? (
              <>
                <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
                <h3 className="text-2xl font-bold text-brand-black mb-2">¡Importación Completada!</h3>
                <p className="text-gray-600 mb-3">
                  Se importaron <b>{result.count}</b> expedientes y sus tareas asociadas.
                </p>
                {(result.draftCount ?? 0) > 0 && (
                  <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3 mb-6">
                    <b>{result.draftCount}</b> expedientes quedaron en estado <b>Borrador (DRAFT)</b> porque aún no tienen Precio, Fecha de Cierre o Tarifa TC. Puedes completarlos desde la pestaña <i>Borradores / Incompletos</i>.
                  </p>
                )}
                <button 
                  onClick={() => router.push('/dashboard/transactions?view=incomplete')}
                  className="bg-brand-black text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-800"
                >
                  Revisar Expedientes Importados
                </button>
              </>
            ) : (
              <>
                <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                <h3 className="text-2xl font-bold text-brand-black mb-2">Import Failed</h3>
                <p className="text-gray-600 mb-6">{result.error}</p>
                <button 
                  onClick={() => setStep('upload')}
                  className="bg-gray-200 text-gray-800 px-6 py-2 rounded-lg text-sm font-medium"
                >
                  Try Again
                </button>
              </>
            )}
          </div>
        )}

      </div>
    </div>
  )
}

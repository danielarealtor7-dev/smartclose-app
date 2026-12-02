import { z } from 'zod'

export const TransactionSideSchema = z.enum(['BUYER', 'LISTING', 'DUAL'])
export const FinancingTypeSchema = z.enum(['FHA', 'VA', 'CONVENTIONAL', 'CASH', 'OTHER'])
export const PropertyTypeSchema = z.enum(['SINGLE_FAMILY', 'CONDO', 'MANUFACTURED', 'NEW_CONSTRUCTION', 'OTHER'])
export const TransactionStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'PENDING', 'CLOSED', 'CANCELLED'])

const optionalUuid = z
  .string()
  .uuid()
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null))

const optionalDate = z
  .string()
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null))

const optionalNumber = z
  .coerce
  .number()
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null))


export const TransactionSchema = z.object({
  id: z.string().uuid().optional(),
  org_id: z.string().uuid().optional(),
  
  // Property Info
  property_address: z.string().min(1, 'Property address is required'),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(2, 'State is required'),
  zip_code: z.string().min(5, 'ZIP is required'),
  property_type: PropertyTypeSchema.default('SINGLE_FAMILY'),
  
  // Transaction Details
  transaction_side: TransactionSideSchema,
  status: TransactionStatusSchema.default('ACTIVE'),
  price: z.coerce.number().min(0, 'Price must be positive'),
  emd_amount: optionalNumber,
  commission_tc: optionalNumber,
  financing_type: FinancingTypeSchema.default('CONVENTIONAL'),
  
  // People (Names & Contact Info)
  buyer_names: z.string().optional().nullable(),
  buyer_email: z.string().optional().nullable(),
  buyer_phone: z.string().optional().nullable(),
  seller_names: z.string().optional().nullable(),
  seller_email: z.string().optional().nullable(),
  seller_phone: z.string().optional().nullable(),
  
  // Contacts (IDs)
  buyer_agent_id: optionalUuid,
  listing_agent_id: optionalUuid,
  escrow_agent_id: optionalUuid,
  lender_id: optionalUuid,
  title_company_id: optionalUuid,
  assigned_tc_id: optionalUuid,
  inspector_id: optionalUuid,
  
  // Dates
  effective_date: optionalDate,
  inspection_deadline: optionalDate,
  closing_date: optionalDate,
  
  // Misc
  notes: z.string().optional().nullable(),
  drive_folder_url: z.string().optional().nullable(),
  is_archived: z.boolean().default(false),
  import_batch_id: optionalUuid,
  import_row_number: z.number().int().nullable().optional(),

  // TC Billing, LOA Check-in & Post-Close Retention
  tc_fee_status: z.enum(['PENDING_INVOICE', 'INVOICED', 'PAID']).optional().nullable(),
  tc_fee_payer: z.enum(['TITLE', 'AGENT', 'BUYER', 'SELLER']).optional().nullable(),
  tc_fee_invoiced_at: z.string().optional().nullable(),
  tc_fee_paid_at: z.string().optional().nullable(),
  lender_last_checkin_at: z.string().optional().nullable(),
  lender_checkin_status: z.string().optional().nullable(),
  lender_checkin_notes: z.string().optional().nullable(),
  post_close_review_sent_at: z.string().optional().nullable(),
  post_close_referral_sent_at: z.string().optional().nullable(),
  post_close_anniversary_sent_at: z.string().optional().nullable(),
})

export type Transaction = z.infer<typeof TransactionSchema>


export const DateStatusSchema = z.enum(['PENDING', 'COMPLETED', 'WAIVED', 'EXTENDED'])

export const TransactionDateSchema = z.object({
  id: z.string().uuid().optional(),
  transaction_id: z.string().uuid(),
  name: z.string().min(1, 'Name is required'),
  type: z.string().min(1, 'Type is required'),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  due_time: z.string().optional().nullable(),
  original_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  responsible_id: z.string().uuid().optional().nullable(),
  contractual_source: z.string().optional().nullable(),
  related_document_id: z.string().uuid().optional().nullable(),
  status: DateStatusSchema.default('PENDING'),
  reminders: z.any().optional(),
  notes: z.string().optional().nullable(),
})

export type TransactionDate = z.infer<typeof TransactionDateSchema>

export const DeadlineChangeSchema = z.object({
  id: z.string().uuid().optional(),
  transaction_date_id: z.string().uuid(),
  old_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  new_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  reason: z.string().min(1, 'Reason is required'),
  addendum_url: z.string().optional().nullable(),
  changed_by: z.string().uuid().optional().nullable(),
})

export type DeadlineChange = z.infer<typeof DeadlineChangeSchema>

export const TaskStatusSchema = z.enum(['PENDING', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'WAIVED'])

export const TaskSchema = z.object({
  id: z.string().uuid().optional(),
  transaction_id: z.string().uuid(),
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional().nullable(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD').optional().nullable(),
  status: TaskStatusSchema.default('PENDING'),
  assigned_to: z.string().uuid().optional().nullable(),
  waiting_on: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  related_date_id: z.string().uuid().optional().nullable(),
  priority: z.string().default('MEDIUM'),
  notes: z.string().optional().nullable(),
  related_document_id: z.string().uuid().optional().nullable(),
  completed_at: z.string().optional().nullable(),
  completed_by: z.string().uuid().optional().nullable(),
})

export type Task = z.infer<typeof TaskSchema>

export const TaskTemplateSchema = z.object({
  id: z.string().uuid().optional(),
  org_id: z.string().uuid().optional(),
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional().nullable(),
  transaction_side: z.string().optional().nullable(),
  condition_property_type: z.string().optional().nullable(),
  condition_financing_type: z.string().optional().nullable(),
})

export type TaskTemplate = z.infer<typeof TaskTemplateSchema>

export const TaskTemplateItemSchema = z.object({
  id: z.string().uuid().optional(),
  template_id: z.string().uuid(),
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  relative_due_days: z.coerce.number().optional().nullable(),
  reference_date_type: z.string().optional().nullable(),
  priority: z.string().default('MEDIUM'),
})

export type TaskTemplateItem = z.infer<typeof TaskTemplateItemSchema>


// --- Communications & Templates ---
export const EmailTemplateSchema = z.object({
  id: z.string().uuid(),
  org_id: z.string().uuid(),
  name: z.string(),
  subject_template: z.string(),
  body_template: z.string(),
  created_at: z.string(),
});
export type EmailTemplate = z.infer<typeof EmailTemplateSchema>;

export const CommunicationLogTypeSchema = z.enum([
  'Email Draft',
  'Email Sent',
  'Email Received',
  'Call',
  'SMS',
  'Note',
  'Follow-Up'
]);
export type CommunicationLogType = z.infer<typeof CommunicationLogTypeSchema>;

export const CommunicationLogSchema = z.object({
  id: z.string().uuid(),
  transaction_id: z.string().uuid(),
  type: CommunicationLogTypeSchema,
  contact_id: z.string().uuid().nullable().optional(),
  method: z.string().nullable().optional(),
  subject: z.string().nullable().optional(),
  summary: z.string(),
  follow_up_date: z.string().nullable().optional(),
  waiting_on: z.string().nullable().optional(),
  user_id: z.string().uuid().nullable().optional(),
  related_document_id: z.string().uuid().nullable().optional(),
  created_at: z.string(),
});
export type CommunicationLog = z.infer<typeof CommunicationLogSchema>;

export const ImportBatchSchema = z.object({
  id: z.string().uuid(),
  org_id: z.string().uuid(),
  filename: z.string(),
  worksheet: z.string(),
  total_rows: z.number().int(),
  imported_rows: z.number().int(),
  status: z.enum(['COMPLETED', 'UNDONE']),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string()
})

export type ImportBatch = z.infer<typeof ImportBatchSchema>

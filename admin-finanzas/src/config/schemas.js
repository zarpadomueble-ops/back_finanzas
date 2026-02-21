const { z } = require('../middleware/validation');

const uuidSchema = z.string().uuid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha inválido (YYYY-MM-DD).');

const loginSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(200)
});

const customerBodySchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().min(1).max(255),
  notes: z.string().trim().max(5000).optional().default('')
});

const categoryBodySchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().min(1).max(255),
  type: z.enum(['income', 'expense', 'both'])
});

const transactionBodySchema = z.object({
  id: uuidSchema.optional(),
  type: z.enum(['income', 'expense']),
  customer_id: uuidSchema.nullable().optional(),
  category_id: uuidSchema.nullable().optional(),
  amount_cents: z.number().int().positive(),
  currency: z.literal('ARS').default('ARS'),
  date: dateSchema,
  detail: z.string().trim().max(5000).optional().default(''),
  method: z.string().trim().max(120).optional().default('')
});

const transactionsQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  customerId: uuidSchema.optional(),
  type: z.enum(['income', 'expense']).optional(),
  categoryId: uuidSchema.optional(),
  q: z.string().trim().max(255).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

const summaryQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  customerId: uuidSchema.optional(),
  categoryId: uuidSchema.optional(),
  type: z.enum(['income', 'expense']).optional()
});

const importBodySchema = z.object({
  customers: z.array(
    z.object({
      id: uuidSchema.optional(),
      name: z.string().trim().min(1).max(255),
      notes: z.string().trim().max(5000).optional().default('')
    })
  ).default([]),
  categories: z.array(
    z.object({
      id: uuidSchema.optional(),
      name: z.string().trim().min(1).max(255),
      type: z.enum(['income', 'expense', 'both'])
    })
  ).default([]),
  transactions: z.array(
    z.object({
      id: uuidSchema.optional(),
      type: z.enum(['income', 'expense']),
      customer_id: uuidSchema.nullable().optional(),
      category_id: uuidSchema.nullable().optional(),
      amount_cents: z.number().int().positive(),
      currency: z.literal('ARS').default('ARS'),
      date: dateSchema,
      detail: z.string().trim().max(5000).optional().default(''),
      method: z.string().trim().max(120).optional().default('')
    })
  ).default([])
});

module.exports = {
  loginSchema,
  customerBodySchema,
  categoryBodySchema,
  transactionBodySchema,
  transactionsQuerySchema,
  summaryQuerySchema,
  importBodySchema,
  uuidSchema
};

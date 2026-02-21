const express = require('express');
const { requireAdminSession } = require('../middleware/auth');
const { csrfProtection } = require('../middleware/csrf');
const { validateBody, validateQuery } = require('../middleware/validation');
const {
  customerBodySchema,
  categoryBodySchema,
  transactionBodySchema,
  transactionsQuerySchema,
  summaryQuerySchema,
  importBodySchema,
  uuidSchema
} = require('../config/schemas');
const {
  listCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getCustomerDetail,
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  getSummary,
  exportData,
  importData
} = require('../services/finanzas-service');
const { asyncHandler } = require('../utils/async-handler');
const { HttpError } = require('../utils/http-error');

const router = express.Router();
const DEFAULT_TRANSACTIONS_PAGE = 1;
const DEFAULT_TRANSACTIONS_LIMIT = 50;
const MAX_TRANSACTIONS_LIMIT = 200;

router.use(requireAdminSession);
router.use(csrfProtection);

function getTenantId(req) {
  return req.session?.adminFin?.tenantId;
}

function parseUuidParam(value) {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, 'ID inválido.');
  }

  return parsed.data;
}

function firstQueryValue(value) {
  return Array.isArray(value) ? value[0] : value;
}

function parseIntegerWithFallback(value, fallback) {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sanitizeTransactionsPagination(req, _res, next) {
  const parsedPage = parseIntegerWithFallback(firstQueryValue(req.query?.page), DEFAULT_TRANSACTIONS_PAGE);
  const parsedLimit = parseIntegerWithFallback(firstQueryValue(req.query?.limit), DEFAULT_TRANSACTIONS_LIMIT);

  const page = parsedPage >= 1 ? parsedPage : DEFAULT_TRANSACTIONS_PAGE;
  const limitBase = parsedLimit >= 1 ? parsedLimit : DEFAULT_TRANSACTIONS_LIMIT;
  const limit = Math.min(MAX_TRANSACTIONS_LIMIT, limitBase);

  req.query = {
    ...req.query,
    page: String(page),
    limit: String(limit)
  };

  return next();
}

router.get(
  '/summary',
  validateQuery(summaryQuerySchema),
  asyncHandler(async (req, res) => {
    const summary = await getSummary(getTenantId(req), req.validatedQuery);
    res.json({ ok: true, data: summary });
  })
);

router.get(
  '/customers',
  asyncHandler(async (req, res) => {
    const customers = await listCustomers(getTenantId(req));
    res.json({ ok: true, data: customers });
  })
);

router.post(
  '/customers',
  validateBody(customerBodySchema),
  asyncHandler(async (req, res) => {
    const customer = await createCustomer(getTenantId(req), req.body);
    res.status(201).json({ ok: true, data: customer });
  })
);

router.put(
  '/customers/:id',
  validateBody(customerBodySchema.omit({ id: true })),
  asyncHandler(async (req, res) => {
    const customerId = parseUuidParam(req.params.id);
    const customer = await updateCustomer(getTenantId(req), customerId, req.body);
    res.json({ ok: true, data: customer });
  })
);

router.delete(
  '/customers/:id',
  asyncHandler(async (req, res) => {
    const customerId = parseUuidParam(req.params.id);
    await deleteCustomer(getTenantId(req), customerId);
    res.json({ ok: true });
  })
);

router.get(
  '/customers/:id/summary',
  validateQuery(summaryQuerySchema),
  asyncHandler(async (req, res) => {
    const customerId = parseUuidParam(req.params.id);
    const detail = await getCustomerDetail(getTenantId(req), customerId, req.validatedQuery);
    res.json({ ok: true, data: detail });
  })
);

router.get(
  '/categories',
  asyncHandler(async (req, res) => {
    const categories = await listCategories(getTenantId(req));
    res.json({ ok: true, data: categories });
  })
);

router.post(
  '/categories',
  validateBody(categoryBodySchema),
  asyncHandler(async (req, res) => {
    const category = await createCategory(getTenantId(req), req.body);
    res.status(201).json({ ok: true, data: category });
  })
);

router.put(
  '/categories/:id',
  validateBody(categoryBodySchema.omit({ id: true })),
  asyncHandler(async (req, res) => {
    const categoryId = parseUuidParam(req.params.id);
    const category = await updateCategory(getTenantId(req), categoryId, req.body);
    res.json({ ok: true, data: category });
  })
);

router.delete(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const categoryId = parseUuidParam(req.params.id);
    await deleteCategory(getTenantId(req), categoryId);
    res.json({ ok: true });
  })
);

router.get(
  '/transactions',
  sanitizeTransactionsPagination,
  validateQuery(transactionsQuerySchema),
  asyncHandler(async (req, res) => {
    const transactions = await listTransactions(getTenantId(req), req.validatedQuery);
    res.json({ ok: true, data: transactions.items, pagination: transactions.pagination });
  })
);

router.post(
  '/transactions',
  validateBody(transactionBodySchema),
  asyncHandler(async (req, res) => {
    const transaction = await createTransaction(getTenantId(req), req.body);
    res.status(201).json({ ok: true, data: transaction });
  })
);

router.put(
  '/transactions/:id',
  validateBody(transactionBodySchema.omit({ id: true })),
  asyncHandler(async (req, res) => {
    const transactionId = parseUuidParam(req.params.id);
    const transaction = await updateTransaction(getTenantId(req), transactionId, req.body);
    res.json({ ok: true, data: transaction });
  })
);

router.delete(
  '/transactions/:id',
  asyncHandler(async (req, res) => {
    const transactionId = parseUuidParam(req.params.id);
    await deleteTransaction(getTenantId(req), transactionId);
    res.json({ ok: true });
  })
);

router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const data = await exportData(getTenantId(req));

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="admin-finanzas-export-${Date.now()}.json"`);
    res.json({ ok: true, data });
  })
);

router.post(
  '/import',
  validateBody(importBodySchema),
  asyncHandler(async (req, res) => {
    const result = await importData(getTenantId(req), req.body);
    res.json({ ok: true, data: result });
  })
);

module.exports = { finanzasRouter: router };

const { v4: uuidv4 } = require('uuid');
const { runQuery, withTransaction } = require('../db/pool');
const { HttpError } = require('../utils/http-error');

const TABLES = {
  customers: 'admin_fin_customers',
  categories: 'admin_fin_categories',
  transactions: 'admin_fin_transactions'
};
const DEFAULT_TRANSACTIONS_PAGE = 1;
const DEFAULT_TRANSACTIONS_LIMIT = 50;
const MAX_TRANSACTIONS_LIMIT = 200;

async function execute(connection, sql, params = []) {
  if (connection) {
    const [rows] = await connection.execute(sql, params);
    return rows;
  }

  return runQuery(sql, params);
}

function parseIntegerWithFallback(value, fallback) {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function sanitizeTransactionsPagination(filters = {}) {
  const rawPage = parseIntegerWithFallback(filters.page, DEFAULT_TRANSACTIONS_PAGE);
  const rawLimit = parseIntegerWithFallback(filters.limit, DEFAULT_TRANSACTIONS_LIMIT);

  const page = rawPage >= 1 ? rawPage : DEFAULT_TRANSACTIONS_PAGE;
  const limitBase = rawLimit >= 1 ? rawLimit : DEFAULT_TRANSACTIONS_LIMIT;
  const limit = Math.min(MAX_TRANSACTIONS_LIMIT, limitBase);
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

function assertSqlParams(sql, params, contextLabel) {
  const placeholderCount = (sql.match(/\?/g) || []).length;
  if (placeholderCount !== params.length) {
    throw new HttpError(400, `Parámetros de consulta inválidos (${contextLabel}).`);
  }

  const hasInvalidParam = params.some(
    (param) =>
      param === undefined ||
      (typeof param === 'number' && !Number.isFinite(param)) ||
      (typeof param === 'string' && param.trim() === '')
  );

  if (hasInvalidParam) {
    throw new HttpError(400, `Parámetros de consulta inválidos (${contextLabel}).`);
  }
}

function debugTransactionsSql(contextLabel, sql, params) {
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  console.debug(`[finanzas:${contextLabel}] sql=${sql.replace(/\s+/g, ' ').trim()}`);
  console.debug(`[finanzas:${contextLabel}] params=`, params);
  console.debug(`[finanzas:${contextLabel}] types=`, params.map((param) => typeof param));
}

async function runTransactionsQuery(sql, params, contextLabel) {
  assertSqlParams(sql, params, contextLabel);
  debugTransactionsSql(contextLabel, sql, params);
  return runQuery(sql, params);
}

function buildTransactionFilterWhere(tenantId, filters = {}, options = {}) {
  const clauses = ['t.tenant_id = ?'];
  const params = [tenantId];

  if (filters.from) {
    clauses.push('t.date >= ?');
    params.push(filters.from);
  }

  if (filters.to) {
    clauses.push('t.date <= ?');
    params.push(filters.to);
  }

  if (filters.customerId) {
    clauses.push('t.customer_id = ?');
    params.push(filters.customerId);
  }

  if (filters.categoryId) {
    clauses.push('t.category_id = ?');
    params.push(filters.categoryId);
  }

  if (filters.type) {
    clauses.push('t.type = ?');
    params.push(filters.type);
  }

  if (options.includeTextSearch && filters.q) {
    clauses.push('(t.detail LIKE ? OR t.method LIKE ? OR c.name LIKE ? OR cat.name LIKE ?)');
    const likeValue = `%${filters.q}%`;
    params.push(likeValue, likeValue, likeValue, likeValue);
  }

  return {
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params
  };
}

async function ensureCustomerExists(connection, tenantId, customerId) {
  if (!customerId) return null;

  const rows = await execute(
    connection,
    `SELECT id, tenant_id, name FROM ${TABLES.customers} WHERE id = ? LIMIT 1`,
    [customerId]
  );

  const customer = rows[0];
  if (!customer || customer.tenant_id !== tenantId) {
    throw new HttpError(400, 'customer_id inválido para este tenant.');
  }

  return customer;
}

async function ensureCategoryExists(connection, tenantId, categoryId, transactionType) {
  if (!categoryId) return null;

  const rows = await execute(
    connection,
    `SELECT id, tenant_id, type FROM ${TABLES.categories} WHERE id = ? LIMIT 1`,
    [categoryId]
  );

  const category = rows[0];
  if (!category || category.tenant_id !== tenantId) {
    throw new HttpError(400, 'category_id inválido para este tenant.');
  }

  if (category.type !== 'both' && category.type !== transactionType) {
    throw new HttpError(400, 'La categoría no permite este tipo de movimiento.');
  }

  return category;
}

async function resolveOwnedId(connection, tableName, tenantId, incomingId) {
  if (!incomingId) {
    return uuidv4();
  }

  const rows = await execute(
    connection,
    `SELECT id, tenant_id FROM ${tableName} WHERE id = ? LIMIT 1`,
    [incomingId]
  );

  if (!rows.length) {
    return incomingId;
  }

  const row = rows[0];
  if (row.tenant_id === tenantId) {
    return incomingId;
  }

  return uuidv4();
}

async function listCustomers(tenantId) {
  return runQuery(
    `
      SELECT
        c.id,
        c.name,
        c.notes,
        c.created_at,
        c.updated_at,
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents,
        COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE -t.amount_cents END), 0) AS balance_cents,
        COUNT(t.id) AS transactions_count
      FROM ${TABLES.customers} c
      LEFT JOIN ${TABLES.transactions} t
        ON t.customer_id = c.id
        AND t.tenant_id = c.tenant_id
      WHERE c.tenant_id = ?
      GROUP BY c.id, c.name, c.notes, c.created_at, c.updated_at
      ORDER BY c.name ASC
    `,
    [tenantId]
  );
}

async function createCustomer(tenantId, payload) {
  const id = payload.id || uuidv4();

  await runQuery(
    `
      INSERT INTO ${TABLES.customers} (id, tenant_id, name, notes)
      VALUES (?, ?, ?, ?)
    `,
    [id, tenantId, payload.name, payload.notes || null]
  );

  const rows = await runQuery(
    `SELECT id, name, notes, created_at, updated_at FROM ${TABLES.customers} WHERE id = ? AND tenant_id = ? LIMIT 1`,
    [id, tenantId]
  );

  return rows[0] || null;
}

async function updateCustomer(tenantId, customerId, payload) {
  const result = await runQuery(
    `
      UPDATE ${TABLES.customers}
      SET name = ?, notes = ?
      WHERE id = ? AND tenant_id = ?
    `,
    [payload.name, payload.notes || null, customerId, tenantId]
  );

  if (!result.affectedRows) {
    throw new HttpError(404, 'Cliente no encontrado.');
  }

  const rows = await runQuery(
    `SELECT id, name, notes, created_at, updated_at FROM ${TABLES.customers} WHERE id = ? AND tenant_id = ? LIMIT 1`,
    [customerId, tenantId]
  );

  return rows[0] || null;
}

async function deleteCustomer(tenantId, customerId) {
  const result = await runQuery(
    `DELETE FROM ${TABLES.customers} WHERE id = ? AND tenant_id = ?`,
    [customerId, tenantId]
  );

  if (!result.affectedRows) {
    throw new HttpError(404, 'Cliente no encontrado.');
  }

  return { deleted: true };
}

async function getCustomerDetail(tenantId, customerId, filters = {}) {
  const customers = await runQuery(
    `SELECT id, name, notes, created_at, updated_at FROM ${TABLES.customers} WHERE id = ? AND tenant_id = ? LIMIT 1`,
    [customerId, tenantId]
  );

  const customer = customers[0];
  if (!customer) {
    throw new HttpError(404, 'Cliente no encontrado.');
  }

  const scopedFilters = {
    ...filters,
    customerId
  };

  const summary = await getSummary(tenantId, scopedFilters);
  const transactionsList = await listTransactions(tenantId, {
    ...scopedFilters,
    page: 1,
    limit: 200
  });

  return {
    customer,
    summary,
    transactions: transactionsList.items
  };
}

async function listCategories(tenantId) {
  return runQuery(
    `
      SELECT
        cat.id,
        cat.name,
        cat.type,
        cat.created_at,
        cat.updated_at,
        COUNT(t.id) AS transactions_count
      FROM ${TABLES.categories} cat
      LEFT JOIN ${TABLES.transactions} t
        ON t.category_id = cat.id
        AND t.tenant_id = cat.tenant_id
      WHERE cat.tenant_id = ?
      GROUP BY cat.id, cat.name, cat.type, cat.created_at, cat.updated_at
      ORDER BY cat.name ASC
    `,
    [tenantId]
  );
}

async function createCategory(tenantId, payload) {
  const id = payload.id || uuidv4();

  await runQuery(
    `
      INSERT INTO ${TABLES.categories} (id, tenant_id, name, type)
      VALUES (?, ?, ?, ?)
    `,
    [id, tenantId, payload.name, payload.type]
  );

  const rows = await runQuery(
    `SELECT id, name, type, created_at, updated_at FROM ${TABLES.categories} WHERE id = ? AND tenant_id = ? LIMIT 1`,
    [id, tenantId]
  );

  return rows[0] || null;
}

async function updateCategory(tenantId, categoryId, payload) {
  const result = await runQuery(
    `
      UPDATE ${TABLES.categories}
      SET name = ?, type = ?
      WHERE id = ? AND tenant_id = ?
    `,
    [payload.name, payload.type, categoryId, tenantId]
  );

  if (!result.affectedRows) {
    throw new HttpError(404, 'Categoría no encontrada.');
  }

  const rows = await runQuery(
    `SELECT id, name, type, created_at, updated_at FROM ${TABLES.categories} WHERE id = ? AND tenant_id = ? LIMIT 1`,
    [categoryId, tenantId]
  );

  return rows[0] || null;
}

async function deleteCategory(tenantId, categoryId) {
  const result = await runQuery(
    `DELETE FROM ${TABLES.categories} WHERE id = ? AND tenant_id = ?`,
    [categoryId, tenantId]
  );

  if (!result.affectedRows) {
    throw new HttpError(404, 'Categoría no encontrada.');
  }

  return { deleted: true };
}

async function listTransactions(tenantId, filters = {}) {
  const { page, limit, offset } = sanitizeTransactionsPagination(filters);

  const { whereSql, params } = buildTransactionFilterWhere(tenantId, filters, {
    includeTextSearch: true
  });

  const listSql = `
      SELECT
        t.id,
        t.type,
        t.customer_id,
        t.category_id,
        t.amount_cents,
        t.currency,
        t.date,
        t.detail,
        t.method,
        t.created_at,
        t.updated_at,
        c.name AS customer_name,
        cat.name AS category_name
      FROM ${TABLES.transactions} t
      LEFT JOIN ${TABLES.customers} c
        ON c.id = t.customer_id
        AND c.tenant_id = t.tenant_id
      LEFT JOIN ${TABLES.categories} cat
        ON cat.id = t.category_id
        AND cat.tenant_id = t.tenant_id
      ${whereSql}
      ORDER BY t.date DESC, t.created_at DESC
      LIMIT ?, ?
    `;
  const listParams = [...params, offset, limit];
  const rows = await runTransactionsQuery(
    listSql,
    listParams,
    'listTransactions'
  );

  const countSql = `
      SELECT COUNT(*) AS total
      FROM ${TABLES.transactions} t
      LEFT JOIN ${TABLES.customers} c
        ON c.id = t.customer_id
        AND c.tenant_id = t.tenant_id
      LEFT JOIN ${TABLES.categories} cat
        ON cat.id = t.category_id
        AND cat.tenant_id = t.tenant_id
      ${whereSql}
    `;
  const countRows = await runTransactionsQuery(
    countSql,
    params,
    'listTransactionsCount'
  );

  const total = Number(countRows[0]?.total || 0);
  const pages = total > 0 ? Math.ceil(total / limit) : 1;

  return {
    items: rows,
    pagination: {
      page,
      limit,
      total,
      pages
    }
  };
}

async function createTransaction(tenantId, payload) {
  const transactionId = payload.id || uuidv4();

  return withTransaction(async (connection) => {
    await ensureCustomerExists(connection, tenantId, payload.customer_id || null);
    await ensureCategoryExists(connection, tenantId, payload.category_id || null, payload.type);

    await execute(
      connection,
      `
        INSERT INTO ${TABLES.transactions} (
          id, tenant_id, type, customer_id, category_id, amount_cents, currency, date, detail, method
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        transactionId,
        tenantId,
        payload.type,
        payload.customer_id || null,
        payload.category_id || null,
        payload.amount_cents,
        payload.currency || 'ARS',
        payload.date,
        payload.detail || null,
        payload.method || null
      ]
    );

    const rows = await execute(
      connection,
      `
        SELECT
          t.id,
          t.type,
          t.customer_id,
          t.category_id,
          t.amount_cents,
          t.currency,
          t.date,
          t.detail,
          t.method,
          t.created_at,
          t.updated_at,
          c.name AS customer_name,
          cat.name AS category_name
        FROM ${TABLES.transactions} t
        LEFT JOIN ${TABLES.customers} c ON c.id = t.customer_id AND c.tenant_id = t.tenant_id
        LEFT JOIN ${TABLES.categories} cat ON cat.id = t.category_id AND cat.tenant_id = t.tenant_id
        WHERE t.id = ? AND t.tenant_id = ?
        LIMIT 1
      `,
      [transactionId, tenantId]
    );

    return rows[0] || null;
  });
}

async function updateTransaction(tenantId, transactionId, payload) {
  return withTransaction(async (connection) => {
    const existingRows = await execute(
      connection,
      `SELECT id FROM ${TABLES.transactions} WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [transactionId, tenantId]
    );

    if (!existingRows.length) {
      throw new HttpError(404, 'Movimiento no encontrado.');
    }

    await ensureCustomerExists(connection, tenantId, payload.customer_id || null);
    await ensureCategoryExists(connection, tenantId, payload.category_id || null, payload.type);

    await execute(
      connection,
      `
        UPDATE ${TABLES.transactions}
        SET type = ?, customer_id = ?, category_id = ?, amount_cents = ?, currency = ?, date = ?, detail = ?, method = ?
        WHERE id = ? AND tenant_id = ?
      `,
      [
        payload.type,
        payload.customer_id || null,
        payload.category_id || null,
        payload.amount_cents,
        payload.currency || 'ARS',
        payload.date,
        payload.detail || null,
        payload.method || null,
        transactionId,
        tenantId
      ]
    );

    const rows = await execute(
      connection,
      `
        SELECT
          t.id,
          t.type,
          t.customer_id,
          t.category_id,
          t.amount_cents,
          t.currency,
          t.date,
          t.detail,
          t.method,
          t.created_at,
          t.updated_at,
          c.name AS customer_name,
          cat.name AS category_name
        FROM ${TABLES.transactions} t
        LEFT JOIN ${TABLES.customers} c ON c.id = t.customer_id AND c.tenant_id = t.tenant_id
        LEFT JOIN ${TABLES.categories} cat ON cat.id = t.category_id AND cat.tenant_id = t.tenant_id
        WHERE t.id = ? AND t.tenant_id = ?
        LIMIT 1
      `,
      [transactionId, tenantId]
    );

    return rows[0] || null;
  });
}

async function deleteTransaction(tenantId, transactionId) {
  const result = await runQuery(
    `DELETE FROM ${TABLES.transactions} WHERE id = ? AND tenant_id = ?`,
    [transactionId, tenantId]
  );

  if (!result.affectedRows) {
    throw new HttpError(404, 'Movimiento no encontrado.');
  }

  return { deleted: true };
}

async function getSummary(tenantId, filters = {}) {
  const { whereSql, params } = buildTransactionFilterWhere(tenantId, filters, {
    includeTextSearch: false
  });

  const totalsRows = await runQuery(
    `
      SELECT
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents,
        COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE -t.amount_cents END), 0) AS balance_cents,
        COUNT(*) AS transactions_count
      FROM ${TABLES.transactions} t
      ${whereSql}
    `,
    params
  );

  const expensesByCategory = await runQuery(
    `
      SELECT
        COALESCE(cat.name, 'Sin categoría') AS label,
        SUM(t.amount_cents) AS total_cents
      FROM ${TABLES.transactions} t
      LEFT JOIN ${TABLES.categories} cat
        ON cat.id = t.category_id
        AND cat.tenant_id = t.tenant_id
      ${whereSql} ${whereSql ? 'AND' : 'WHERE'} t.type = 'expense'
      GROUP BY label
      ORDER BY total_cents DESC
      LIMIT 12
    `,
    params
  );

  const monthlyRows = await runQuery(
    `
      SELECT
        DATE_FORMAT(t.date, '%Y-%m') AS month,
        SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END) AS income_cents,
        SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END) AS expense_cents
      FROM ${TABLES.transactions} t
      ${whereSql}
      GROUP BY DATE_FORMAT(t.date, '%Y-%m')
      ORDER BY month ASC
    `,
    params
  );

  const topCustomers = await runQuery(
    `
      SELECT
        COALESCE(c.name, 'Sin cliente') AS customer_name,
        SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END) AS income_cents,
        SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END) AS expense_cents,
        SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE -t.amount_cents END) AS balance_cents
      FROM ${TABLES.transactions} t
      LEFT JOIN ${TABLES.customers} c
        ON c.id = t.customer_id
        AND c.tenant_id = t.tenant_id
      ${whereSql}
      GROUP BY COALESCE(c.name, 'Sin cliente')
      ORDER BY balance_cents DESC
      LIMIT 10
    `,
    params
  );

  return {
    totals: totalsRows[0] || {
      income_cents: 0,
      expense_cents: 0,
      balance_cents: 0,
      transactions_count: 0
    },
    charts: {
      expensesByCategory,
      monthlyIncomeExpense: monthlyRows,
      topCustomers
    }
  };
}

async function exportData(tenantId) {
  const [customers, categories, transactions] = await Promise.all([
    runQuery(
      `SELECT id, name, notes, created_at, updated_at FROM ${TABLES.customers} WHERE tenant_id = ? ORDER BY created_at ASC`,
      [tenantId]
    ),
    runQuery(
      `SELECT id, name, type, created_at, updated_at FROM ${TABLES.categories} WHERE tenant_id = ? ORDER BY created_at ASC`,
      [tenantId]
    ),
    runQuery(
      `SELECT id, type, customer_id, category_id, amount_cents, currency, date, detail, method, created_at, updated_at
       FROM ${TABLES.transactions}
       WHERE tenant_id = ?
       ORDER BY date ASC, created_at ASC`,
      [tenantId]
    )
  ]);

  return {
    version: 1,
    tenant_id: tenantId,
    exported_at: new Date().toISOString(),
    customers,
    categories,
    transactions
  };
}

async function importData(tenantId, payload) {
  return withTransaction(async (connection) => {
    const customerIdMap = new Map();
    const categoryIdMap = new Map();
    const transactionIdMap = new Map();

    const dedupeCustomers = [];
    const seenCustomerIds = new Set();
    for (const customer of payload.customers || []) {
      const key = customer.id || uuidv4();
      if (seenCustomerIds.has(key)) continue;
      seenCustomerIds.add(key);
      dedupeCustomers.push({
        ...customer,
        id: customer.id || key
      });
    }

    const dedupeCategories = [];
    const seenCategoryIds = new Set();
    for (const category of payload.categories || []) {
      const key = category.id || uuidv4();
      if (seenCategoryIds.has(key)) continue;
      seenCategoryIds.add(key);
      dedupeCategories.push({
        ...category,
        id: category.id || key
      });
    }

    const dedupeTransactions = [];
    const seenTransactionIds = new Set();
    for (const tx of payload.transactions || []) {
      const key = tx.id || uuidv4();
      if (seenTransactionIds.has(key)) continue;
      seenTransactionIds.add(key);
      dedupeTransactions.push({
        ...tx,
        id: tx.id || key
      });
    }

    for (const customer of dedupeCustomers) {
      const resolvedId = await resolveOwnedId(connection, TABLES.customers, tenantId, customer.id);
      if (customer.id) customerIdMap.set(customer.id, resolvedId);

      await execute(
        connection,
        `
          INSERT INTO ${TABLES.customers} (id, tenant_id, name, notes)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            tenant_id = VALUES(tenant_id),
            name = VALUES(name),
            notes = VALUES(notes),
            updated_at = CURRENT_TIMESTAMP
        `,
        [resolvedId, tenantId, customer.name, customer.notes || null]
      );
    }

    for (const category of dedupeCategories) {
      const resolvedId = await resolveOwnedId(connection, TABLES.categories, tenantId, category.id);
      if (category.id) categoryIdMap.set(category.id, resolvedId);

      await execute(
        connection,
        `
          INSERT INTO ${TABLES.categories} (id, tenant_id, name, type)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            tenant_id = VALUES(tenant_id),
            name = VALUES(name),
            type = VALUES(type),
            updated_at = CURRENT_TIMESTAMP
        `,
        [resolvedId, tenantId, category.name, category.type]
      );
    }

    for (const tx of dedupeTransactions) {
      const resolvedTxId = await resolveOwnedId(connection, TABLES.transactions, tenantId, tx.id);
      if (tx.id) transactionIdMap.set(tx.id, resolvedTxId);

      const mappedCustomerId = tx.customer_id
        ? customerIdMap.get(tx.customer_id) || tx.customer_id
        : null;
      const mappedCategoryId = tx.category_id
        ? categoryIdMap.get(tx.category_id) || tx.category_id
        : null;

      if (mappedCustomerId) {
        await ensureCustomerExists(connection, tenantId, mappedCustomerId);
      }

      if (mappedCategoryId) {
        await ensureCategoryExists(connection, tenantId, mappedCategoryId, tx.type);
      }

      await execute(
        connection,
        `
          INSERT INTO ${TABLES.transactions} (
            id, tenant_id, type, customer_id, category_id, amount_cents, currency, date, detail, method
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            tenant_id = VALUES(tenant_id),
            type = VALUES(type),
            customer_id = VALUES(customer_id),
            category_id = VALUES(category_id),
            amount_cents = VALUES(amount_cents),
            currency = VALUES(currency),
            date = VALUES(date),
            detail = VALUES(detail),
            method = VALUES(method),
            updated_at = CURRENT_TIMESTAMP
        `,
        [
          resolvedTxId,
          tenantId,
          tx.type,
          mappedCustomerId,
          mappedCategoryId,
          tx.amount_cents,
          tx.currency || 'ARS',
          tx.date,
          tx.detail || null,
          tx.method || null
        ]
      );
    }

    return {
      imported: {
        customers: dedupeCustomers.length,
        categories: dedupeCategories.length,
        transactions: dedupeTransactions.length
      },
      remappedIds: {
        customers: Object.fromEntries(customerIdMap.entries()),
        categories: Object.fromEntries(categoryIdMap.entries()),
        transactions: Object.fromEntries(transactionIdMap.entries())
      }
    };
  });
}

module.exports = {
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
};

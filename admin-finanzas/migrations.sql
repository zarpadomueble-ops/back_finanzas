-- MySQL 8+
-- Módulo Admin Finanzas

CREATE TABLE IF NOT EXISTS admin_fin_customers (
  id CHAR(36) NOT NULL,
  tenant_id VARCHAR(128) NOT NULL,
  name VARCHAR(255) NOT NULL,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_admin_fin_customers_tenant (tenant_id),
  KEY idx_admin_fin_customers_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_fin_categories (
  id CHAR(36) NOT NULL,
  tenant_id VARCHAR(128) NOT NULL,
  name VARCHAR(255) NOT NULL,
  type ENUM('income', 'expense', 'both') NOT NULL DEFAULT 'both',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_admin_fin_categories_tenant_name (tenant_id, name),
  KEY idx_admin_fin_categories_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_fin_transactions (
  id CHAR(36) NOT NULL,
  tenant_id VARCHAR(128) NOT NULL,
  type ENUM('income', 'expense') NOT NULL,
  customer_id CHAR(36) NULL,
  category_id CHAR(36) NULL,
  amount_cents INT UNSIGNED NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'ARS',
  date DATE NOT NULL,
  detail TEXT NULL,
  method VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_admin_fin_transactions_tenant (tenant_id),
  KEY idx_admin_fin_transactions_date (date),
  KEY idx_admin_fin_transactions_customer_id (customer_id),
  KEY idx_admin_fin_transactions_category_id (category_id),
  KEY idx_admin_fin_transactions_type (type),
  CONSTRAINT fk_admin_fin_transactions_customer
    FOREIGN KEY (customer_id) REFERENCES admin_fin_customers(id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_admin_fin_transactions_category
    FOREIGN KEY (category_id) REFERENCES admin_fin_categories(id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabla opcional de lockout persistente (no obligatoria para ejecución básica)
CREATE TABLE IF NOT EXISTS admin_fin_login_lockouts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  login_key VARCHAR(300) NOT NULL,
  failures INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_failure_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_admin_fin_login_key (login_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

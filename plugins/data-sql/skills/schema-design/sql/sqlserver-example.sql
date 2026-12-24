-- A small shop: the patterns of patterns.md in SQL Server. This plugin's CI creates it and proves that each rule refuses bad rows.
SET QUOTED_IDENTIFIER ON; -- filtered indexes need it, and sqlcmd turns it off
CREATE TABLE customers (
  id bigint IDENTITY PRIMARY KEY,
  email nvarchar(254) NOT NULL CHECK (email LIKE '%_@_%'),
  name nvarchar(200) NOT NULL CHECK (LEN(name) >= 1),
  created_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
  deleted_at datetime2 NULL
);
-- One active account per address. A deleted one does not block a new one. The default collation ignores case.
CREATE UNIQUE INDEX customers_email_active ON customers (email) WHERE deleted_at IS NULL;

CREATE TABLE products (
  id bigint IDENTITY PRIMARY KEY,
  sku nvarchar(40) NOT NULL UNIQUE,
  name nvarchar(200) NOT NULL,
  price decimal(12, 2) NOT NULL CHECK (price >= 0),
  currency char(3) NOT NULL CHECK (currency COLLATE Latin1_General_BIN2 LIKE '[A-Z][A-Z][A-Z]'),
  attributes nvarchar(max) NOT NULL DEFAULT '{}' CHECK (ISJSON(attributes, OBJECT) = 1)
);

CREATE TABLE orders (
  id bigint IDENTITY PRIMARY KEY,
  public_id uniqueidentifier NOT NULL UNIQUE DEFAULT NEWID(), -- in addresses and mails: the number of orders stays private
  customer_id bigint NOT NULL REFERENCES customers,
  status varchar(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'shipped', 'cancelled')),
  placed_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
  cancelled_at datetime2 NULL,
  CHECK ((status = 'cancelled' AND cancelled_at IS NOT NULL) OR (status <> 'cancelled' AND cancelled_at IS NULL)),
  INDEX orders_customer_placed (customer_id, placed_at DESC, id DESC) -- "my orders", newest first
);

CREATE TABLE order_lines (
  order_id bigint NOT NULL REFERENCES orders ON DELETE CASCADE,
  line_no int NOT NULL CHECK (line_no > 0),
  product_id bigint NOT NULL REFERENCES products,
  quantity int NOT NULL CHECK (quantity > 0),
  unit_price decimal(12, 2) NOT NULL CHECK (unit_price >= 0), -- the price of that day
  PRIMARY KEY (order_id, line_no),
  INDEX order_lines_product (product_id)
);

CREATE TABLE order_status_changes (
  id bigint IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES orders ON DELETE CASCADE,
  status varchar(20) NOT NULL,
  changed_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
  INDEX order_status_changes_order (order_id, changed_at)
);

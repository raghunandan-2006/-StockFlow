CREATE TABLE business (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  currency varchar(3) NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata'
);

CREATE TABLE branch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  code text NOT NULL CHECK (btrim(code) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  UNIQUE (business_id, id),
  UNIQUE (business_id, code),
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_name text NOT NULL CHECK (btrim(login_name) <> ''),
  password_digest text,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (login_name)
);

CREATE TABLE role_permission (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'cashier')),
  permission text NOT NULL CHECK (btrim(permission) <> ''),
  UNIQUE (role, permission)
);

CREATE TABLE membership (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'cashier')),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (business_id, id),
  UNIQUE (business_id, user_id),
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (user_id) REFERENCES app_user (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE branch_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  member_id uuid NOT NULL,
  UNIQUE (business_id, branch_id, member_id),
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, member_id) REFERENCES membership (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE auth_session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  member_id uuid NOT NULL,
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at timestamptz(3) NOT NULL,
  revoked_at timestamptz(3),
  CHECK (expires_at > created_at),
  FOREIGN KEY (business_id, member_id) REFERENCES membership (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE category (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  name text NOT NULL CHECK (btrim(name) <> ''),
  UNIQUE (business_id, id),
  UNIQUE (business_id, name),
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE tax_code (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  code text NOT NULL CHECK (btrim(code) <> ''),
  rate numeric(7,4) NOT NULL CHECK (rate BETWEEN 0 AND 100),
  UNIQUE (business_id, id),
  UNIQUE (business_id, code),
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE product (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  category_id uuid NOT NULL,
  tax_id uuid NOT NULL,
  sku text NOT NULL CHECK (btrim(sku) <> ''),
  barcode text CHECK (barcode IS NULL OR btrim(barcode) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  unit text NOT NULL CHECK (unit IN ('each', 'kg')),
  perishable boolean NOT NULL,
  active boolean NOT NULL DEFAULT true,
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0 AND unit_price <> 'NaN'),
  UNIQUE (business_id, id),
  UNIQUE (business_id, sku),
  UNIQUE (business_id, barcode),
  FOREIGN KEY (business_id, category_id) REFERENCES category (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, tax_id) REFERENCES tax_code (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE supplier (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  name text NOT NULL CHECK (btrim(name) <> ''),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE supplier_product (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  product_id uuid NOT NULL,
  pack_qty numeric NOT NULL CHECK (abs(pack_qty) < 1000000000000 AND scale(pack_qty) <= 3 AND pack_qty > 0),
  lead_days integer CHECK (lead_days >= 0),
  UNIQUE (business_id, supplier_id, product_id),
  FOREIGN KEY (business_id, supplier_id) REFERENCES supplier (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES product (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE purchase_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'submitted', 'partial', 'received', 'cancelled')),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, id),
  UNIQUE (business_id, branch_id, id, supplier_id),
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, supplier_id) REFERENCES supplier (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE purchase_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  order_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity numeric NOT NULL CHECK (abs(quantity) < 1000000000000 AND scale(quantity) <= 3 AND quantity > 0),
  unit_cost numeric(18,2) NOT NULL CHECK (unit_cost >= 0 AND unit_cost <> 'NaN'),
  UNIQUE (business_id, branch_id, order_id, id, product_id),
  FOREIGN KEY (business_id, branch_id, order_id, supplier_id) REFERENCES purchase_order (business_id, branch_id, id, supplier_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, supplier_id, product_id) REFERENCES supplier_product (business_id, supplier_id, product_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE goods_receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  order_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, id, order_id),
  FOREIGN KEY (business_id, branch_id, order_id) REFERENCES purchase_order (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE lot (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  lot_code text NOT NULL CHECK (btrim(lot_code) <> ''),
  expiry date,
  quarantined boolean NOT NULL DEFAULT false,
  unit_cost numeric(18,2) NOT NULL CHECK (unit_cost >= 0 AND unit_cost <> 'NaN'),
  on_hand numeric NOT NULL DEFAULT 0 CHECK (abs(on_hand) < 1000000000000 AND scale(on_hand) <= 3),
  CHECK (on_hand >= 0),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, product_id, id),
  UNIQUE (business_id, branch_id, product_id, lot_code),
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES product (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE receipt_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  order_id uuid NOT NULL,
  order_item_id uuid NOT NULL,
  product_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  quantity numeric NOT NULL CHECK (abs(quantity) < 1000000000000 AND scale(quantity) <= 3 AND quantity > 0),
  unit_cost numeric(18,2) NOT NULL CHECK (unit_cost >= 0 AND unit_cost <> 'NaN'),
  UNIQUE (business_id, branch_id, product_id, lot_id, id),
  FOREIGN KEY (business_id, branch_id, receipt_id, order_id) REFERENCES goods_receipt (business_id, branch_id, id, order_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, order_id, order_item_id, product_id) REFERENCES purchase_item (business_id, branch_id, order_id, id, product_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id) REFERENCES lot (business_id, branch_id, product_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE sale (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  currency varchar(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, id),
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE sale_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity numeric NOT NULL CHECK (abs(quantity) < 1000000000000 AND scale(quantity) <= 3 AND quantity > 0),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0 AND unit_price <> 'NaN'),
  rate numeric(7,4) NOT NULL CHECK (rate BETWEEN 0 AND 100),
  discount numeric(18,2) NOT NULL CHECK (discount >= 0 AND discount <> 'NaN'),
  net numeric(18,2) NOT NULL CHECK (net >= 0 AND net <> 'NaN'),
  tax numeric(18,2) NOT NULL CHECK (tax >= 0 AND tax <> 'NaN'),
  CHECK (net = round(quantity * unit_price, 2) - discount AND tax = round(net * rate / 100, 2)),
  UNIQUE (business_id, branch_id, id, product_id),
  FOREIGN KEY (business_id, branch_id, sale_id) REFERENCES sale (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES product (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE allocation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  line_id uuid NOT NULL,
  product_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  quantity numeric NOT NULL CHECK (abs(quantity) < 1000000000000 AND scale(quantity) <= 3 AND quantity > 0),
  unit_cost numeric(18,2) NOT NULL CHECK (unit_cost >= 0 AND unit_cost <> 'NaN'),
  UNIQUE (business_id, branch_id, product_id, lot_id, id),
  UNIQUE (line_id, lot_id),
  FOREIGN KEY (business_id, branch_id, line_id, product_id) REFERENCES sale_line (business_id, branch_id, id, product_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id) REFERENCES lot (business_id, branch_id, product_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE payment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('cash', 'card', 'other')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id, branch_id, sale_id) REFERENCES sale (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE return_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  line_id uuid NOT NULL,
  product_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  approved_by uuid,
  quantity numeric NOT NULL CHECK (abs(quantity) < 1000000000000 AND scale(quantity) <= 3 AND quantity > 0),
  status text NOT NULL CHECK (status IN ('requested', 'approved', 'rejected')),
  disposition text NOT NULL CHECK (disposition IN ('resell', 'quarantine', 'discard')),
  CHECK ((status = 'requested') = (approved_by IS NULL)),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, id),
  FOREIGN KEY (business_id, branch_id, line_id, product_id) REFERENCES sale_line (business_id, branch_id, id, product_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, requested_by) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, approved_by) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE refund (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  return_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id, branch_id, return_id) REFERENCES return_item (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE stock_count (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'posted', 'cancelled')),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, id),
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE stock_adjustment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  count_id uuid,
  actor_id uuid NOT NULL,
  product_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  observed numeric NOT NULL CHECK (abs(observed) < 1000000000000 AND scale(observed) <= 3),
  CHECK (observed >= 0),
  expected numeric NOT NULL CHECK (expected >= 0 AND expected < 1000000000000 AND scale(expected) <= 3),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, product_id, lot_id, id),
  FOREIGN KEY (business_id, branch_id, count_id) REFERENCES stock_count (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id) REFERENCES lot (business_id, branch_id, product_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE stock_movement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  allocation_id uuid UNIQUE,
  adjustment_id uuid UNIQUE,
  receipt_item_id uuid UNIQUE,
  kind text NOT NULL CHECK (kind IN ('opening', 'receipt', 'sale', 'adjustment')),
  delta numeric NOT NULL CHECK (abs(delta) < 1000000000000 AND scale(delta) <= 3),
  CHECK (delta <> 0),
  CHECK ((kind = 'sale') = (allocation_id IS NOT NULL) AND (kind = 'adjustment') = (adjustment_id IS NOT NULL) AND (kind = 'receipt') = (receipt_item_id IS NOT NULL)),
  CHECK (kind = 'adjustment' OR (kind = 'sale') = (delta < 0)),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id) REFERENCES lot (business_id, branch_id, product_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id, allocation_id) REFERENCES allocation (business_id, branch_id, product_id, lot_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id, adjustment_id) REFERENCES stock_adjustment (business_id, branch_id, product_id, lot_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id, receipt_item_id) REFERENCES receipt_item (business_id, branch_id, product_id, lot_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE stock_policy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  reorder_point numeric NOT NULL CHECK (abs(reorder_point) < 1000000000000 AND scale(reorder_point) <= 3),
  CHECK (reorder_point >= 0),
  expiry_warning_days integer NOT NULL CHECK (expiry_warning_days >= 0),
  UNIQUE (business_id, branch_id, product_id),
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES product (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE inventory_alert (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  lot_id uuid,
  kind text NOT NULL CHECK (kind IN ('low_stock', 'expiry')),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at timestamptz(3),
  CHECK ((kind = 'expiry') = (lot_id IS NOT NULL)),
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES product (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, product_id, lot_id) REFERENCES lot (business_id, branch_id, product_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE idempotency_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  operation text NOT NULL CHECK (btrim(operation) <> ''),
  request_key uuid NOT NULL,
  payload jsonb NOT NULL,
  sale_id uuid NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, actor_id, operation, request_key),
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, sale_id) REFERENCES sale (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE forecast_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  model_version text NOT NULL CHECK (btrim(model_version) <> ''),
  method text NOT NULL CHECK (btrim(method) <> ''),
  cutoff date NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status text NOT NULL CHECK (status IN ('running', 'complete', 'failed')),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE forecast_result (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  run_id uuid NOT NULL,
  product_id uuid NOT NULL,
  horizon_days integer NOT NULL CHECK (horizon_days IN (7,14,30)),
  predicted numeric NOT NULL CHECK (abs(predicted) < 1000000000000 AND scale(predicted) <= 3),
  lower_bound numeric NOT NULL,
  upper_bound numeric NOT NULL,
  CHECK (lower_bound >= 0 AND predicted BETWEEN lower_bound AND upper_bound AND upper_bound < 1000000000000),
  UNIQUE (business_id, branch_id, product_id, id),
  UNIQUE (run_id, branch_id, product_id, horizon_days),
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, product_id) REFERENCES product (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, run_id) REFERENCES forecast_run (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE reorder_recommendation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  forecast_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity numeric NOT NULL CHECK (abs(quantity) < 1000000000000 AND scale(quantity) <= 3 AND quantity > 0),
  inputs jsonb NOT NULL CHECK (jsonb_typeof(inputs) = 'object'),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, branch_id, id),
  FOREIGN KEY (business_id, branch_id, product_id, forecast_id) REFERENCES forecast_result (business_id, branch_id, product_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE recommendation_review (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  recommendation_id uuid NOT NULL UNIQUE,
  actor_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id, branch_id, recommendation_id) REFERENCES reorder_recommendation (business_id, branch_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE audit_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  branch_id uuid,
  actor_id uuid,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.]{0,63}$'),
  resource_type text NOT NULL CHECK (btrim(resource_type) <> ''),
  resource_id uuid NOT NULL,
  request_id uuid NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'failure')),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id) REFERENCES business (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id) REFERENCES branch (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, actor_id) REFERENCES membership (business_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (business_id, branch_id, actor_id) REFERENCES branch_assignment (business_id, branch_id, member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

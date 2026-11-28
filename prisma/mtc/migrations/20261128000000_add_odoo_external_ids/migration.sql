ALTER TABLE "procurement_tracking"
  ADD COLUMN IF NOT EXISTS "odoo_pr_line_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "odoo_po_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "odoo_po_line_id" INTEGER;

CREATE INDEX IF NOT EXISTS "procurement_tracking_odoo_pr_line_id_idx" ON "procurement_tracking"("odoo_pr_line_id");
CREATE INDEX IF NOT EXISTS "procurement_tracking_odoo_po_id_idx" ON "procurement_tracking"("odoo_po_id");
CREATE INDEX IF NOT EXISTS "procurement_tracking_odoo_po_line_id_idx" ON "procurement_tracking"("odoo_po_line_id");

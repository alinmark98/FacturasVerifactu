-- Fix: borradores descartados antes de la corrección de dominio (Fase 1)
-- tienen status = 'Cancelled' en lugar de status = 'Voided'.
--
-- Criterio seguro:
--   - status = 'Cancelled'
--   - invoice_number IS NULL  → nunca fue emitida (sin número fiscal)
--   - sin InvoiceRecord asociado → sin rastro en VeriFactu
--
-- Verificar antes de ejecutar:
--   SELECT COUNT(*) FROM invoices
--   WHERE status = 'Cancelled' AND invoice_number IS NULL
--     AND id NOT IN (SELECT invoice_id FROM invoice_records);
--
-- Ejecutar en producción como script ad-hoc (no requiere migración EF Core).

UPDATE invoices
SET    status = 'Voided'
WHERE  status = 'Cancelled'
  AND  invoice_number IS NULL
  AND  id NOT IN (
         SELECT invoice_id FROM invoice_records
       );

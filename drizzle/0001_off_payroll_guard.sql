-- Hard guarantee: staff who are not on payroll can never get a payslip,
-- even if application code has a bug. Also blocks changes to finalized runs.
CREATE OR REPLACE FUNCTION payslip_guard() RETURNS trigger AS $$
DECLARE
  emp_status payroll_status;
  rstatus run_status;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT payroll_status INTO emp_status FROM employees WHERE id = NEW.employee_id;
    IF emp_status IS DISTINCT FROM 'on_payroll' THEN
      RAISE EXCEPTION 'Employee % is not on payroll; payslips are not allowed', NEW.employee_id;
    END IF;
    SELECT status INTO rstatus FROM payroll_runs WHERE id = NEW.run_id;
  ELSE
    SELECT status INTO rstatus FROM payroll_runs WHERE id = OLD.run_id;
  END IF;
  IF rstatus = 'finalized' THEN
    RAISE EXCEPTION 'Payroll run is finalized; payslips cannot be changed';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER payslip_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON payslips
FOR EACH ROW EXECUTE FUNCTION payslip_guard();

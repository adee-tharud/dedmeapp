CREATE OR REPLACE FUNCTION public.enforce_message_delivery_schedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.delivery_delay_hours := CASE WHEN NEW.timing_type = 'longer_wait' THEN 48 ELSE 0 END;
    NEW.delivery_due_at := NULL;
    NEW.delivery_escalation_event_id := NULL;
  ELSE
    -- Nested writes come from the check-in cancellation trigger below. Client
    -- writes execute at depth 1 and cannot forge a schedule or shorten a delay.
    IF auth.role() IS DISTINCT FROM 'service_role' AND pg_trigger_depth() = 1 AND (
      NEW.delivery_delay_hours IS DISTINCT FROM OLD.delivery_delay_hours
      OR NEW.delivery_due_at IS DISTINCT FROM OLD.delivery_due_at
      OR NEW.delivery_escalation_event_id IS DISTINCT FROM OLD.delivery_escalation_event_id
    ) THEN
      RAISE EXCEPTION 'Message scheduling fields are server-managed.';
    END IF;
    IF NEW.timing_type IS DISTINCT FROM OLD.timing_type THEN
      NEW.delivery_delay_hours := CASE WHEN NEW.timing_type = 'longer_wait' THEN 48 ELSE 0 END;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

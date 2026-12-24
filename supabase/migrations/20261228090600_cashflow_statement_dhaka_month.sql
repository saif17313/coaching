-- Owner 2026-12-24: show Bangladesh time everywhere. The batch cash statement counted a month from midnight UTC,
-- so a payment taken between 12 AM and 6 AM Bangladesh time on the 1st fell into the month before.
-- It now counts the month from midnight in Asia/Dhaka and says so (basis 'posted_dhaka').
-- Same signature, same keys, same checks; only the month window and the basis value change.
-- Apply only after the app code that accepts 'posted_dhaka' is live (it accepts both values).
-- Undo: re-run the function body from 20261019000100_office_expenses_and_financial_statement.sql.
CREATE OR REPLACE FUNCTION public.coaching_office_cashflow_statement(p_batch_id uuid,p_period text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_start timestamptz;v_end timestamptz;v_paid numeric;v_ref numeric;v_waiv numeric;v_billed numeric;v_exp numeric;v_rev numeric;v_count bigint;
BEGIN
 IF (select auth.uid()) IS NULL OR NOT public.current_user_is_teacher() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF p_batch_id IS NULL OR p_period IS NULL OR p_period !~ '^(20[0-9]{2})-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'INVALID_FILTER'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.batches WHERE id=p_batch_id) THEN RAISE EXCEPTION 'BATCH_NOT_FOUND'; END IF;
 v_start:=((p_period||'-01')::date::timestamp AT TIME ZONE 'Asia/Dhaka');v_end:=(((p_period||'-01')::date + interval '1 month')::timestamp AT TIME ZONE 'Asia/Dhaka');
 SELECT coalesce(sum(p.amount_minor),0),count(*) INTO v_paid,v_count FROM public.payments p JOIN public.monthly_dues d ON d.id=p.due_id
 WHERE d.batch_id=p_batch_id AND p.created_at>=v_start AND p.created_at<v_end;
 SELECT coalesce(sum(a.amount_minor),0) INTO v_ref FROM public.payment_adjustments a JOIN public.monthly_dues d ON d.id=a.due_id
 WHERE d.batch_id=p_batch_id AND a.kind='refund' AND a.created_at>=v_start AND a.created_at<v_end;
 SELECT coalesce(sum(a.amount_minor),0) INTO v_waiv FROM public.payment_adjustments a JOIN public.monthly_dues d ON d.id=a.due_id
 WHERE d.batch_id=p_batch_id AND a.kind='waiver' AND a.created_at>=v_start AND a.created_at<v_end;
 SELECT coalesce(sum(d.amount_minor),0) INTO v_billed FROM public.monthly_dues d WHERE d.batch_id=p_batch_id AND d.bill_period=p_period;
 SELECT coalesce(sum(x.amount_minor),0) INTO v_exp FROM public.office_expenses x WHERE x.batch_id=p_batch_id AND x.created_at>=v_start AND x.created_at<v_end;
 SELECT coalesce(sum(x.amount_minor),0) INTO v_rev FROM public.office_expense_reversals r JOIN public.office_expenses x ON x.id=r.expense_id
 WHERE x.batch_id=p_batch_id AND r.created_at>=v_start AND r.created_at<v_end;
 RETURN pg_catalog.jsonb_build_object('batchId',p_batch_id,'period',p_period,'currency','BDT','unit','paisa','basis','posted_dhaka',
 'grossCollectionsMinor',v_paid::text,'refundsMinor',v_ref::text,'netCollectionsMinor',(v_paid-v_ref)::text,
 'grossExpensesMinor',v_exp::text,'reversedExpensesMinor',v_rev::text,'netExpensesMinor',(v_exp-v_rev)::text,
 'netCashFlowMinor',(v_paid-v_ref-v_exp+v_rev)::text,'waiversMemoMinor',v_waiv::text,
 'billedMemoMinor',v_billed::text,'paymentCount',v_count);
END $$;
REVOKE ALL ON FUNCTION public.coaching_office_cashflow_statement(uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coaching_office_cashflow_statement(uuid,text) TO authenticated;

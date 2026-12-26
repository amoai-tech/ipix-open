-- IPI-1564: validate an itemized approved budget at the durable save boundary.
-- Older rate-based plans have no expenses array and keep their existing behavior.
-- Existing grants are unchanged by create or replace; the helper stays private.
create or replace function ipix_private.validate_itemized_shoot_budget()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_budget jsonb := new.budget_breakdown;
  v_plan jsonb := new.approved_plan;
  v_expenses jsonb;
  v_expense jsonb;
  v_assumption jsonb;
  v_label text;
  v_amount_text text;
  v_amount numeric;
  v_total_text text;
  v_total numeric;
  v_sum numeric := 0;
  v_currency text;
  v_ceiling numeric;
begin
  -- The ceiling binds every saved plan. A budget with no finished total cannot
  -- show that it is within the ceiling, so it is refused too.
  if v_plan ? 'budgetCeiling' then
    if v_budget->>'status' is distinct from 'ok'
       or jsonb_typeof(v_plan->'budgetCeiling') is distinct from 'number'
       or jsonb_typeof(v_budget->'total') is distinct from 'number' then
      raise exception 'Budget ceiling or total is invalid' using errcode='23514';
    end if;
    v_ceiling := (v_plan->>'budgetCeiling')::numeric;
    if v_ceiling <= 0 or (v_budget->>'total')::numeric > v_ceiling then
      raise exception 'Budget total exceeds ceiling' using errcode='23514';
    end if;
  end if;

  if jsonb_typeof(v_budget) is distinct from 'object'
     or not (v_budget ? 'expenses') then
    return new;
  end if;

  v_expenses := v_budget->'expenses';
  if jsonb_typeof(v_expenses) is distinct from 'array'
     or jsonb_array_length(v_expenses) < 1
     or jsonb_array_length(v_expenses) > 100 then
    raise exception 'Itemized budget expenses are invalid' using errcode='23514';
  end if;
  if v_budget->>'status' is distinct from 'ok' then
    raise exception 'Itemized budget is not complete' using errcode='23514';
  end if;
  if jsonb_typeof(v_budget->'missingInputs') is distinct from 'array'
     or jsonb_array_length(v_budget->'missingInputs') > 0 then
    raise exception 'Itemized budget has missing inputs' using errcode='23514';
  end if;
  -- The server states who supplied the expenses; a missing statement is not proof.
  if v_budget->>'expensesSource' is distinct from 'operator' then
    raise exception 'Itemized expenses require operator review' using errcode='23514';
  end if;
  if jsonb_typeof(v_budget->'assumptions') is distinct from 'array' then
    raise exception 'Itemized budget assumptions are invalid' using errcode='23514';
  end if;
  for v_assumption in select value from jsonb_array_elements(v_budget->'assumptions') loop
    if v_assumption->>'key' = 'expenses' and v_assumption->>'source' = 'model' then
      raise exception 'Itemized expenses require operator review' using errcode='23514';
    end if;
  end loop;
  if jsonb_typeof(v_budget->'currency') is distinct from 'string' then
    raise exception 'Itemized budget currency is invalid' using errcode='23514';
  end if;
  v_currency := v_budget->>'currency';
  if v_currency not in ('USD','EUR','GBP','CAD','AUD') then
    raise exception 'Itemized budget currency is invalid' using errcode='23514';
  end if;

  for v_expense in select value from jsonb_array_elements(v_expenses) loop
    if jsonb_typeof(v_expense) is distinct from 'object'
       or jsonb_typeof(v_expense->'label') is distinct from 'string'
       or jsonb_typeof(v_expense->'amountMinor') is distinct from 'number' then
      raise exception 'Itemized budget expense is invalid' using errcode='23514';
    end if;
    v_label := btrim(v_expense->>'label');
    if char_length(v_label) < 1 or char_length(v_label) > 120 then
      raise exception 'Itemized budget expense label is invalid' using errcode='23514';
    end if;
    v_amount_text := v_expense->>'amountMinor';
    if v_amount_text is null or v_amount_text !~ '^[0-9]+$' then
      raise exception 'Itemized budget amountMinor is invalid' using errcode='23514';
    end if;
    v_amount := v_amount_text::numeric;
    if v_amount > 100000000 then
      raise exception 'Itemized budget amountMinor is out of range' using errcode='23514';
    end if;
    v_sum := v_sum + v_amount;
  end loop;

  if jsonb_typeof(v_budget->'total') is distinct from 'number' then
    raise exception 'Itemized budget total is invalid' using errcode='23514';
  end if;
  v_total_text := v_budget->>'total';
  if v_total_text is null or v_total_text !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'Itemized budget total is invalid' using errcode='23514';
  end if;
  v_total := v_total_text::numeric;
  if v_total <> v_sum / 100 then
    raise exception 'Itemized budget total must match expenses' using errcode='23514';
  end if;
  if v_total > 99999999.99 then
    raise exception 'Itemized budget total is out of range' using errcode='23514';
  end if;

  return new;
end
$$;

drop trigger if exists shoots_itemized_budget_check on shoot.shoots;
create trigger shoots_itemized_budget_check
before insert or update of budget_breakdown, approved_plan on shoot.shoots
for each row execute function ipix_private.validate_itemized_shoot_budget();

revoke all on function ipix_private.validate_itemized_shoot_budget() from public,anon,authenticated,service_role;

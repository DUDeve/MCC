-- Performance tables from the QRH (take-off anti-ice off/on, landing) are
-- stored as documents of kind 'performance': one document per weight.
-- meta: { source, weight, venr | vref, vapp, cut, note }, section: to-off | to-on | landing
-- body: [{ t: temperature, v: [values …] (null = not legible in the QRH), shade }]
alter table public.documents drop constraint if exists documents_kind_check;
alter table public.documents add constraint documents_kind_check
  check (kind in ('checklist', 'abnormal', 'procedure', 'limitation', 'performance'));

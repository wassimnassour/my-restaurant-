create index orders_active on orders(created) where not jsonb_exists(work,'done') and not jsonb_exists(work,'cancel');
create index refund_time on refunds(created);
create index refunds_shift on refunds(shift);
create index drafts_pending on drafts(id) where not sold;
create index order_time on orders(created);
create function immutable_posting() returns trigger language plpgsql as $$
begin
 raise exception 'Posting is immutable';
end $$;
create trigger ledger_immutable before update or delete on points for each row execute function immutable_posting();
create trigger journal_immutable before update or delete on events for each row execute function immutable_posting();
create trigger refund_immutable before update or delete on refunds for each row execute function immutable_posting();
create trigger order_immutable before update of sale,shift,created,day,num,id or delete on orders for each row execute function immutable_posting();
create trigger closed_immutable before update or delete on shifts for each row when (old.closed is not null) execute function immutable_posting();

create trigger dashboard_audit after insert or update or delete on public.role_requests for each row execute function public.audit_dashboard_change();

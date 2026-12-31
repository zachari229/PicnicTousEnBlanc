-- L'administrateur peut supprimer n'importe quelle réservation, avec ses tickets.
-- À exécuter après 003-personnes-par-billet.sql.
create or replace function public.supprimer_reservation(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform prive.exiger_admin();
  delete from public.reservations where id = p_id;
  if not found then raise exception 'Réservation introuvable.'; end if;
end $$;

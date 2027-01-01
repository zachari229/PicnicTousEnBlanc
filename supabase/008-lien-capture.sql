-- Lien privé vers la capture du paiement, joint au message WhatsApp du client.
-- La clé est l'empreinte SHA-256 du jeton de la réservation : elle ouvre la capture,
-- mais ne permet pas de retrouver le jeton, donc ni la page ticket ni le QR code.
-- Le lien cesse de marcher quand la capture est effacée (3 mois après l'événement).
create or replace function public.capture_paiement(p_cle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('reference', r.reference, 'montant', r.montant, 'image', p.image)
  from public.preuves p join public.reservations r on r.id = p.reservation_id
  where p_cle ~ '^[0-9a-f]{64}$'
    and encode(sha256(convert_to(r.jeton::text, 'UTF8')), 'hex') = p_cle;
$$;
revoke all on function public.capture_paiement(text) from public;
grant execute on function public.capture_paiement(text) to anon, authenticated;

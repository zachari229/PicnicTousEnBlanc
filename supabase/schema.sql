-- =====================================================================
-- Winner Event's : base de données (Supabase / PostgreSQL)
-- À exécuter une fois sur un projet Supabase neuf.
-- Principe : le public lit seulement le contenu visible du site. Les
-- réservations et les tickets ne passent que par les fonctions plus bas.
-- =====================================================================

create schema if not exists prive;
revoke all on schema prive from public;
grant usage on schema prive to anon, authenticated;

-- ---------- Administrateurs ----------
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cree_le timestamptz not null default now()
);

create function prive.est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create function prive.exiger_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not prive.est_admin() then
    raise exception 'Accès réservé à l''administrateur';
  end if;
end $$;

-- Texte aléatoire sans caractères ambigus (ni I, L, O, U)
create function prive.code_aleatoire(p_longueur int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  octets bytea := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'));
  resultat text := '';
begin
  for i in 0 .. least(p_longueur, 32) - 1 loop
    resultat := resultat || substr(alphabet, get_byte(octets, i) % 32 + 1, 1);
  end loop;
  return resultat;
end $$;

-- ---------- Contenu du site ----------
create table public.reglages (
  cle text primary key,
  valeur jsonb not null
);

create table public.tarifs (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(nom) between 1 and 80),
  prix integer not null check (prix >= 0),
  avantages text[] not null default '{}',
  places integer check (places >= 0),          -- vide = illimité
  visible boolean not null default true,
  ordre integer not null default 0
);

create table public.partenaires (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'partenaire' check (type in ('partenaire', 'sponsor')),
  nom text not null check (length(nom) between 1 and 120),
  role text not null default '',
  image_url text check (image_url ~ '^(https?://|/)'),
  image_chemin text,
  lien text check (lien ~ '^https?://'),
  visible boolean not null default true,
  ordre integer not null default 0
);

create table public.galerie (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('photo', 'video')),
  titre text not null default '',
  url text not null check (url ~ '^https?://'),
  chemin text,                                  -- fichier stocké, vide pour un lien
  visible boolean not null default true,
  ordre integer not null default 0,
  cree_le timestamptz not null default now()
);

create table public.programme (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (length(titre) between 1 and 160),
  description text not null default '',
  visible boolean not null default true,
  ordre integer not null default 0
);

create table public.faq (
  id uuid primary key default gen_random_uuid(),
  question text not null check (length(question) between 1 and 300),
  reponse text not null default '',
  visible boolean not null default true,
  ordre integer not null default 0
);

-- ---------- Réservations, tickets, entrées ----------
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default 'WE-' || prive.code_aleatoire(6),
  jeton uuid not null unique default gen_random_uuid(),   -- lien secret du client
  prenom text not null check (length(prenom) between 1 and 80),
  nom text not null check (length(nom) between 1 and 80),
  telephone text not null check (telephone ~ '^[0-9]{8,15}$'),
  tarif_id uuid references public.tarifs(id) on delete set null,
  tarif_nom text not null,
  prix_unitaire integer not null,
  quantite integer not null check (quantite between 1 and 10),
  montant integer generated always as (prix_unitaire * quantite) stored,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'confirmee', 'annulee')),
  paiement_mode text,
  paiement_reference text,
  note text not null default '',
  cree_le timestamptz not null default now(),
  confirmee_le timestamptz
);
create index on public.reservations (statut, cree_le desc);
create index on public.reservations (telephone);
create index on public.reservations (tarif_id);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  numero integer not null,
  code text not null unique default prive.code_aleatoire(16),
  statut text not null default 'valide' check (statut in ('valide', 'utilise', 'annule')),
  utilise_le timestamptz,
  utilise_par text,
  unique (reservation_id, numero)
);

create table public.acces_scan (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(nom) between 1 and 80),
  jeton_empreinte bytea not null unique,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  dernier_usage timestamptz
);

-- ---------- Règles d'accès ----------
alter table public.admins       enable row level security;
alter table public.reglages     enable row level security;
alter table public.tarifs       enable row level security;
alter table public.partenaires  enable row level security;
alter table public.galerie      enable row level security;
alter table public.programme    enable row level security;
alter table public.faq          enable row level security;
alter table public.reservations enable row level security;
alter table public.tickets      enable row level security;
alter table public.acces_scan   enable row level security;

revoke all on all tables in schema public from anon, authenticated;

grant select on public.reglages, public.tarifs, public.partenaires,
  public.galerie, public.programme, public.faq to anon, authenticated;
grant insert, update, delete on public.reglages, public.tarifs, public.partenaires,
  public.galerie, public.programme, public.faq to authenticated;
grant select on public.admins, public.reservations, public.tickets to authenticated;
grant update (note) on public.reservations to authenticated;
grant select (id, nom, actif, cree_le, dernier_usage), update (nom, actif), delete
  on public.acces_scan to authenticated;

create policy lecture on public.reglages for select using (true);
create policy gestion on public.reglages for all to authenticated
  using ((select prive.est_admin())) with check ((select prive.est_admin()));

do $$
declare t text;
begin
  foreach t in array array['tarifs', 'partenaires', 'galerie', 'programme', 'faq'] loop
    execute format('create policy lecture on public.%I for select using (visible)', t);
    execute format('create policy gestion on public.%I for all to authenticated
      using ((select prive.est_admin())) with check ((select prive.est_admin()))', t);
  end loop;
end $$;

create policy soi on public.admins for select to authenticated using (user_id = (select auth.uid()));
create policy lecture on public.reservations for select to authenticated using ((select prive.est_admin()));
create policy note on public.reservations for update to authenticated
  using ((select prive.est_admin())) with check ((select prive.est_admin()));
create policy lecture on public.tickets for select to authenticated using ((select prive.est_admin()));
create policy gestion on public.acces_scan for all to authenticated
  using ((select prive.est_admin())) with check ((select prive.est_admin()));

-- ---------- Fonctions publiques ----------

-- Places vendues : seules les réservations confirmées comptent.
create function prive.places_vendues(p_tarif uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(quantite), 0)::int from public.reservations
  where tarif_id = p_tarif and statut = 'confirmee';
$$;

create function public.creer_reservation(
  p_prenom text, p_nom text, p_telephone text, p_tarif uuid, p_quantite integer
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  t public.tarifs;
  r public.reservations;
  tel text := regexp_replace(coalesce(p_telephone, ''), '\D', '', 'g');
begin
  if coalesce(length(trim(p_prenom)), 0) not between 1 and 80
     or coalesce(length(trim(p_nom)), 0) not between 1 and 80 then
    raise exception 'Indiquez votre prénom et votre nom.';
  end if;
  if tel !~ '^[0-9]{8,15}$' then
    raise exception 'Le numéro de téléphone n''est pas valide.';
  end if;
  if p_quantite is null or p_quantite not between 1 and 10 then
    raise exception 'Vous pouvez réserver de 1 à 10 places.';
  end if;

  select * into t from public.tarifs where id = p_tarif and visible;
  if not found then
    raise exception 'Ce billet n''est plus disponible.';
  end if;
  if t.places is not null and prive.places_vendues(t.id) + p_quantite > t.places then
    raise exception 'Il ne reste plus assez de places pour ce billet.';
  end if;

  -- Freins contre les envois abusifs
  if (select count(*) from public.reservations
      where telephone = tel and statut = 'en_attente') >= 5 then
    raise exception 'Vous avez déjà plusieurs réservations en attente. Contactez-nous sur WhatsApp.';
  end if;
  if (select count(*) from public.reservations where cree_le > now() - interval '1 hour') >= 500 then
    raise exception 'Trop de demandes en ce moment. Réessayez dans quelques minutes.';
  end if;

  insert into public.reservations (prenom, nom, telephone, tarif_id, tarif_nom, prix_unitaire, quantite)
  values (trim(p_prenom), trim(p_nom), tel, t.id, t.nom, t.prix, p_quantite)
  returning * into r;

  return jsonb_build_object('reference', r.reference, 'jeton', r.jeton, 'montant', r.montant,
    'tarif', r.tarif_nom, 'quantite', r.quantite);
end $$;

-- Le client ouvre son lien secret : état de la réservation, puis ses tickets.
create function public.mon_ticket(p_jeton uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'reference', r.reference, 'prenom', r.prenom, 'nom', r.nom, 'statut', r.statut,
    'tarif', r.tarif_nom, 'quantite', r.quantite, 'montant', r.montant,
    'tickets', case when r.statut = 'confirmee' then
      (select coalesce(jsonb_agg(jsonb_build_object('numero', k.numero, 'code', k.code, 'statut', k.statut)
        order by k.numero), '[]'::jsonb) from public.tickets k where k.reservation_id = r.id)
      else '[]'::jsonb end)
  from public.reservations r where r.jeton = p_jeton;
$$;

-- ---------- Fonctions administrateur ----------
create function public.confirmer_reservation(p_id uuid, p_mode text default null, p_reference text default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.reservations;
  max_places integer;
begin
  perform prive.exiger_admin();
  select * into r from public.reservations where id = p_id for update;
  if not found then raise exception 'Réservation introuvable.'; end if;
  if r.statut = 'confirmee' then return; end if;

  -- Verrou sur le tarif : deux validations simultanées ne dépassent pas la limite
  select places into max_places from public.tarifs where id = r.tarif_id for update;
  if max_places is not null and prive.places_vendues(r.tarif_id) + r.quantite > max_places then
    raise exception 'Il ne reste pas assez de places pour valider cette réservation.';
  end if;

  update public.reservations set statut = 'confirmee', confirmee_le = now(),
    paiement_mode = nullif(trim(p_mode), ''), paiement_reference = nullif(trim(p_reference), '')
  where id = p_id;
  -- Après une annulation, de nouveaux codes remplacent les anciens
  delete from public.tickets where reservation_id = p_id;
  insert into public.tickets (reservation_id, numero)
  select p_id, n from generate_series(1, r.quantite) n;
end $$;

create function public.annuler_reservation(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform prive.exiger_admin();
  if exists (select 1 from public.tickets where reservation_id = p_id and statut = 'utilise') then
    raise exception 'Un ticket de cette réservation a déjà servi à l''entrée.';
  end if;
  update public.reservations set statut = 'annulee' where id = p_id;
  update public.tickets set statut = 'annule' where reservation_id = p_id;
end $$;

create function public.supprimer_reservation(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform prive.exiger_admin();
  delete from public.reservations where id = p_id and statut <> 'confirmee';
  if not found then
    raise exception 'Annulez d''abord cette réservation.';
  end if;
end $$;

create function public.remettre_ticket(p_ticket uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform prive.exiger_admin();
  update public.tickets set statut = 'valide', utilise_le = null, utilise_par = null
  where id = p_ticket and statut = 'utilise';
end $$;

create function public.creer_acces_scan(p_nom text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare jeton text := prive.code_aleatoire(32);
begin
  perform prive.exiger_admin();
  insert into public.acces_scan (nom, jeton_empreinte)
  values (trim(p_nom), sha256(convert_to(jeton, 'UTF8')));
  return jeton;   -- montré une seule fois, seule l'empreinte est gardée
end $$;

-- ---------- Entrée ----------
create function prive.agent_scan(p_acces text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare agent text;
begin
  if prive.est_admin() then return 'Administrateur'; end if;
  update public.acces_scan set dernier_usage = now()
  where jeton_empreinte = sha256(convert_to(coalesce(p_acces, ''), 'UTF8')) and actif
  returning nom into agent;
  if agent is null then
    raise exception 'Cet accès au scan n''est pas valide ou a été désactivé.';
  end if;
  return agent;
end $$;

create function public.etat_entree(p_acces text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare agent text := prive.agent_scan(p_acces);
begin
  return (select jsonb_build_object('agent', agent,
    'entres', count(*) filter (where statut = 'utilise'),
    'total', count(*) filter (where statut <> 'annule')) from public.tickets);
end $$;

create function public.scanner_ticket(p_code text, p_acces text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  agent text := prive.agent_scan(p_acces);
  propre text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
  k public.tickets;
  resultat text := 'accepte';
begin
  -- Une seule mise à jour peut réussir, même si deux téléphones scannent ensemble
  update public.tickets set statut = 'utilise', utilise_le = now(), utilise_par = agent
  where code = propre and statut = 'valide' returning * into k;
  if not found then
    select * into k from public.tickets where code = propre;
    if not found then return jsonb_build_object('resultat', 'inconnu'); end if;
    resultat := case k.statut when 'utilise' then 'deja_utilise' else 'annule' end;
  end if;
  return (select jsonb_build_object('resultat', resultat, 'nom', r.prenom || ' ' || r.nom,
    'tarif', r.tarif_nom, 'reference', r.reference, 'numero', k.numero, 'quantite', r.quantite,
    'utilise_le', k.utilise_le, 'utilise_par', k.utilise_par)
    from public.reservations r where r.id = k.reservation_id);
end $$;

-- ---------- Droits d'exécution : tout est fermé, puis ouvert un par un ----------
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema prive from public, anon, authenticated;
grant execute on function prive.est_admin() to anon, authenticated;
grant execute on function public.creer_reservation(text, text, text, uuid, integer),
  public.mon_ticket(uuid), public.etat_entree(text), public.scanner_ticket(text, text)
  to anon, authenticated;
grant execute on function public.confirmer_reservation(uuid, text, text),
  public.annuler_reservation(uuid), public.supprimer_reservation(uuid),
  public.remettre_ticket(uuid), public.creer_acces_scan(text) to authenticated;

-- ---------- Photos et vidéos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('medias', 'medias', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']);

create policy medias_gestion on storage.objects for all to authenticated
  using (bucket_id = 'medias' and (select prive.est_admin()))
  with check (bucket_id = 'medias' and (select prive.est_admin()));

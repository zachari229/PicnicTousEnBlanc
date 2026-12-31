-- Contenu actuel du site, repris pour être modifiable dans /we-admin.
insert into public.reglages (cle, valeur) values
('evenement', '{"date":"2027-04-04","debut":"13:00","fin":"23:00","lieu":"Ancienne mairie de Ouèssè-Wogouudo, Collines","email":"contact@winnerevent.com","whatsapp":"2290159535545"}'),
('zones', '{}');

insert into public.tarifs (nom, prix, avantages, ordre) values
('Pass Unique', 5000, array['Espace VIP exclusif', 'Kit premium & goodies', 'Buffet gastronomique', 'Accès backstage', 'Meet & Greet artistes'], 1);

insert into public.partenaires (nom, role, image_url, ordre) values
('Noé Mahugnon', 'Phonographie', '/Image/noe.jpg', 1),
('Terminator Shoot', 'Photographe', '/Image/terminator.jpg', 2),
('Steven MOUSSA', 'CEO SM Impact Sénégal', null, 3),
('Ibrahim DOUMBIA', 'PDG SASU General Security', null, 4),
('Marie KOUASSI', 'Directrice Agri-Invest Côte d''Ivoire', null, 5),
('Jean-Paul BIYONG', 'Fondateur FarmTech Africa', null, 6),
('Amina TOURÉ', 'CEO AgroSolutions Ouèssè', null, 7);

insert into public.programme (titre, description, ordre) values
('Chill & Barbecue', 'Installe-toi dans une ambiance détendue et conviviale où les bonnes vibes rencontrent les saveurs du barbecue. Entre musique douce, rires partagés et moments de relaxation, profite d’un instant simple, chaleureux et mémorable.', 1),
('Cocktail à volonté & Ambiance Festivale', 'Laisse-toi emporter par une atmosphère chic et vibrante où les cocktails coulent à volonté. Entre musique entraînante, énergie positive et échanges spontanés, profite d’un moment de fête élégant et inoubliable.', 2),
('Rencontre & Réseautage', 'Tisse des liens authentiques, rencontre de nouvelles personnes et partage des moments inoubliables dans une ambiance chic, blanche et pleine de bonnes vibes.', 3),
('Jeu & Shooting', 'Repars avec des souvenirs mémorables, de belles rencontres et une énergie nouvelle après une journée remplie de partage, de rires et d’élégance.', 4);

insert into public.faq (question, reponse, ordre) values
('Puis-je acheter un billet sur place le jour J ?', 'La vente sur place est possible dans la limite des places disponibles. Nous vous conseillons fortement de réserver en ligne pour garantir votre accès, les billets étant en nombre limité.', 1),
('Comment fonctionne le remboursement ?', 'Vous pouvez annuler votre réservation jusqu''à 48h avant l''événement pour un remboursement intégral. Passé ce délai, les billets ne sont ni remboursables ni échangeables, sauf en cas d''annulation de l''événement.', 2),
('Les enfants peuvent-ils assister à l''événement ?', 'Oui ! L''événement est familial. Les enfants de moins de 5 ans entrent gratuitement. Pour les familles, notre billet "Famille" (2 adultes + 2 enfants) est l''offre la plus avantageuse.', 3),
('Quels modes de paiement sont acceptés ?', 'Nous acceptons Mobile Money (MTN, Moov), les cartes bancaires Visa/Mastercard, ainsi que les paiements en espèces pour les réservations faites directement auprès de notre équipe.', 4),
('Y a-t-il un parking sur place ?', 'Un parking gratuit est mis à disposition des participants. Nous encourageons également le covoiturage. Des navettes seront disponibles depuis les principaux points de Cotonou.', 5);

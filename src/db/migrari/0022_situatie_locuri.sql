-- Unde s-a executat, pe fiecare pozitie a situatiei (D16; docs/plan-v2.md, Faza 5):
-- „centrala", „etajul 1", ca text pe numarul pozitiei din plan, ca `cantitati`.
--
-- Pe situatie, nu pe plan: aceeasi pozitie din oferta se executa in locuri
-- diferite de la o luna la alta, iar planul e inghetat de la prima situatie.
--
-- Situatiile de dinainte raman fara locuri (`{}`). Valoarea implicita se pune la
-- adaugarea coloanei, fara UPDATE pe randuri, deci trigger-ul din 0020 (situatia
-- aprobata nu se modifica) nu are ce refuza. Tot el tine si coloana noua: cat
-- situatia nu e aprobata, locurile se schimba; aprobata, nu.
ALTER TABLE "situatie" ADD COLUMN "locuri" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "situatie" ADD CONSTRAINT "situatie_locuri_chk" CHECK (jsonb_typeof(locuri) = 'object');

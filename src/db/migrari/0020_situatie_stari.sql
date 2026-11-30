-- Situatia fara bani, aprobarea, receptia (demo-ul din 16 noiembrie 2026, N2;
-- docs/plan-v1.md, Etapa 1). Situatia pleaca intai fara bani la seful de lucrari,
-- care o aproba (uneori taind din cantitati); abia apoi e facturabila. Cat nu e
-- aprobata, cantitatile se schimba.
--
-- Situatiile de dinainte erau deja facturabile: intra ca `aprobata` (default-ul
-- coloanei la adaugare), apoi default-ul devine `de_trimis`, pentru cele noi.
ALTER TABLE "situatie" ADD COLUMN "stare" text DEFAULT 'aprobata' NOT NULL;--> statement-breakpoint
ALTER TABLE "situatie" ALTER COLUMN "stare" SET DEFAULT 'de_trimis';--> statement-breakpoint
ALTER TABLE "situatie" ADD COLUMN "trimisa_la" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "situatie" ADD COLUMN "aprobata_la" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "situatie" ADD CONSTRAINT "situatie_stare_chk"
  CHECK (stare IN ('de_trimis', 'trimisa', 'aprobata'));--> statement-breakpoint

-- 1. Inainte (0006): nicio situatie nu se modifica. Acum: cat nu e aprobata, se
-- schimba cantitatile, nota si data, iar starea merge doar inainte
-- (de_trimis -> trimisa -> aprobata). Identitatea (santier, nr, id) nu se schimba
-- niciodata. Aprobata, nimic. Stergerea ramane doar pe ultima.
CREATE OR REPLACE FUNCTION situatie_doar_ultima() RETURNS trigger AS $$
DECLARE
  ordine text[] := ARRAY['de_trimis', 'trimisa', 'aprobata'];
BEGIN
  IF purjare_permisa(OLD.tenant_id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.stare = 'aprobata' THEN
      RAISE EXCEPTION 'situatia % e aprobata: nu se mai modifica', OLD.nr USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.santier_id IS DISTINCT FROM OLD.santier_id OR NEW.nr IS DISTINCT FROM OLD.nr
       OR NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'situatia % nu-si schimba santierul, numarul sau id-ul', OLD.nr USING ERRCODE = 'restrict_violation';
    END IF;
    IF array_position(ordine, NEW.stare) < array_position(ordine, OLD.stare) THEN
      RAISE EXCEPTION 'situatia % nu se intoarce din % in %', OLD.nr, OLD.stare, NEW.stare USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM situatie s
             WHERE s.tenant_id = OLD.tenant_id AND s.santier_id = OLD.santier_id AND s.nr > OLD.nr) THEN
    RAISE EXCEPTION 'se sterge doar ultima situatie, nu %', OLD.nr USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- 2. O situatie noua doar dupa ce toate cele de dinainte sunt aprobate: cumulatul
-- ei sta pe cantitatile lor, care pana la aprobare se mai pot taia.
CREATE OR REPLACE FUNCTION situatie_dupa_aprobare() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM situatie s
             WHERE s.tenant_id = NEW.tenant_id AND s.santier_id = NEW.santier_id AND s.stare <> 'aprobata') THEN
    RAISE EXCEPTION 'pe santierul % o situatie asteapta aprobarea: alta noua se face dupa', NEW.santier_id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER situatie_dupa_aprobare_trg BEFORE INSERT ON "situatie"
  FOR EACH ROW EXECUTE FUNCTION situatie_dupa_aprobare();--> statement-breakpoint

-- 3. Pe un santier inchis nici aprobarea nu se mai schimba (0012 prindea doar
-- adaugarea si stergerea).
DROP TRIGGER situatie_santier_deschis_trg ON "situatie";--> statement-breakpoint
CREATE TRIGGER situatie_santier_deschis_trg BEFORE INSERT OR UPDATE OR DELETE ON "situatie"
  FOR EACH ROW EXECUTE FUNCTION situatie_santier_deschis();
--> statement-breakpoint

-- 4. Lucrarile in plus fata de oferta (N11): planul inghetat la prima situatie
-- primeste pozitii noi, doar la sfarsit, doar marcate `peste`, iar restul
-- planului (pozitiile vechi, preturile, oferta) ramane neatins.
CREATE OR REPLACE FUNCTION santier_plan_inghetat() RETURNS trigger AS $$
DECLARE
  n_vechi int;
BEGIN
  IF (NEW.plan IS DISTINCT FROM OLD.plan OR NEW.oferta_id IS DISTINCT FROM OLD.oferta_id)
     AND EXISTS (SELECT 1 FROM situatie s WHERE s.tenant_id = OLD.tenant_id AND s.santier_id = OLD.id)
     AND NOT purjare_permisa(OLD.tenant_id) THEN
    n_vechi := coalesce(jsonb_array_length(OLD.plan->'pozitii'), 0);
    IF NEW.oferta_id IS NOT DISTINCT FROM OLD.oferta_id
       AND (NEW.plan - 'pozitii') = (OLD.plan - 'pozitii')
       AND jsonb_array_length(NEW.plan->'pozitii') > n_vechi
       AND coalesce((SELECT jsonb_agg(e ORDER BY i) FROM jsonb_array_elements(NEW.plan->'pozitii') WITH ORDINALITY t(e, i)
                      WHERE i <= n_vechi), '[]'::jsonb) = coalesce(OLD.plan->'pozitii', '[]'::jsonb)
       AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.plan->'pozitii') WITH ORDINALITY t(e, i)
                       WHERE i > n_vechi AND (e->>'peste') IS DISTINCT FROM 'true') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'santierul % are situatii de lucrari: planul nu se mai schimba', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

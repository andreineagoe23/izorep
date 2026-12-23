-- Coloanele bytea pleaca (docs/plan-r2.md, Faza 5). Din 0025 fisierele stau in
-- depozitul de fisiere (Cloudflare R2; SeaweedFS local), iar pe Render cele 24
-- vechi au fost mutate pe 23 decembrie 2026, verificate pe amprenta. De acum
-- `cheie` e singurul loc al fisierului: obligatorie pe cerere, dosare si
-- documentele furnizorilor; la masuratoare goala = pagina scrisa de mana.
--
-- Scrisa de mana, cu partea generata din schema la mijloc (pasul 3).

-- 1. Garda: niciun fisier nu mai e in baza. Pe Render proprietarul e supus
-- RLS-ului (FORCE), deci se numara tenant cu tenant, ca in 0025. Un rand
-- nemutat opreste migrarea, si odata cu ea pornirea, cu ce e de facut: mutarea
-- se face cu versiunea de dinainte, singura care mai stie coloanele.
DO $$
DECLARE t uuid; n bigint; total bigint := 0;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t::text, true);
    SELECT (SELECT count(*) FROM cerere WHERE fisier IS NOT NULL)
         + (SELECT count(*) FROM fisier WHERE continut IS NOT NULL)
         + (SELECT count(*) FROM document_furnizor WHERE fisier IS NOT NULL)
         + (SELECT count(*) FROM masuratoare WHERE poza IS NOT NULL)
      INTO n;
    total := total + n;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
  IF total > 0 THEN
    RAISE EXCEPTION '0026: % fisiere sunt inca in baza, nu in depozit. Muta-le intai cu versiunea de dinainte (git checkout 25b85f2; npm run fisiere-r2 -- --scrie), apoi ruleaza din nou migrarile.', total
      USING ERRCODE = 'check_violation';
  END IF;
END $$;--> statement-breakpoint

-- 2. Regulile care pomeneau coloanele: CHECK-urile „exact una din bytea si
-- cheie” (0025) si mutarea permisa (`mutare_fisier_permisa`). Trigger-ele revin
-- la ce erau inainte de 0025, fara exceptia mutarii.
ALTER TABLE "cerere" DROP CONSTRAINT "cerere_fisier_chk";--> statement-breakpoint
ALTER TABLE "fisier" DROP CONSTRAINT "fisier_continut_chk";--> statement-breakpoint
ALTER TABLE "document_furnizor" DROP CONSTRAINT "document_furnizor_fisier_chk";--> statement-breakpoint
ALTER TABLE "masuratoare" DROP CONSTRAINT "masuratoare_poza_chk";--> statement-breakpoint

DROP TRIGGER masuratoare_doar_adaugare ON "masuratoare";--> statement-breakpoint
DROP TRIGGER document_furnizor_doar_adaugare ON "document_furnizor";--> statement-breakpoint
CREATE OR REPLACE FUNCTION doar_adaugare() RETURNS trigger AS $$
BEGIN
  IF purjare_permisa(OLD.tenant_id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  RAISE EXCEPTION '% nu se % : se adauga o inregistrare noua', TG_TABLE_NAME,
    CASE WHEN TG_OP = 'DELETE' THEN 'sterge' ELSE 'modifica' END
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER masuratoare_doar_adaugare BEFORE UPDATE OR DELETE ON "masuratoare"
  FOR EACH ROW EXECUTE FUNCTION doar_adaugare();--> statement-breakpoint
CREATE TRIGGER document_furnizor_doar_adaugare BEFORE UPDATE OR DELETE ON "document_furnizor"
  FOR EACH ROW EXECUTE FUNCTION doar_adaugare();--> statement-breakpoint

-- `fisier_neschimbat` (0021, 0025): un fisier din dosar se poate doar muta (alt
-- dosar, alt beneficiar); cheia intra in ce nu se schimba.
CREATE OR REPLACE FUNCTION fisier_neschimbat() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.fel <> 'incarcat' AND NOT purjare_permisa(OLD.tenant_id) THEN
      RAISE EXCEPTION 'fisierul % e un document al lucrarii si nu se sterge singur', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF (NEW.id, NEW.nume, NEW.tip, NEW.marime, NEW.sha256, NEW.cheie, NEW.fel, NEW.document, NEW.creat_la)
     IS DISTINCT FROM (OLD.id, OLD.nume, OLD.tip, OLD.marime, OLD.sha256, OLD.cheie, OLD.fel, OLD.document, OLD.creat_la) THEN
    RAISE EXCEPTION 'fisierul % nu se modifica, se poate doar muta', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

DROP FUNCTION mutare_fisier_permisa(uuid, jsonb, jsonb, text);--> statement-breakpoint

-- 3. Generat din schema: cheia obligatorie, coloanele bytea scoase.
ALTER TABLE "cerere" ALTER COLUMN "cheie" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "document_furnizor" ALTER COLUMN "cheie" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "fisier" ALTER COLUMN "cheie" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cerere" DROP COLUMN "fisier";--> statement-breakpoint
ALTER TABLE "document_furnizor" DROP COLUMN "fisier";--> statement-breakpoint
ALTER TABLE "fisier" DROP COLUMN "continut";--> statement-breakpoint
ALTER TABLE "masuratoare" DROP COLUMN "poza";

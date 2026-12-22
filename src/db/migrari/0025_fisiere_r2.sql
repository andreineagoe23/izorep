-- Fisierele pleaca din baza in depozitul de fisiere (Cloudflare R2; SeaweedFS local),
-- docs/plan-r2.md, Faza 1. Patru coloane bytea tineau tot: Excelul clientului
-- (`cerere.fisier`), dosarele (`fisier.continut`), avizele si facturile
-- (`document_furnizor.fisier`), pozele din carnet (`masuratoare.poza`). Pe Render
-- spatiul bazei costa de 20 de ori cat R2 si nu mai scade.
--
-- De acum un rand tine fie octetii (randurile vechi, pana le muta
-- `npm run fisiere-r2`), fie `cheie`, adresa obiectului in depozit, niciodata
-- amandoua. Coloanele bytea raman, golite; se scot separat (Faza 5).
--
-- Mai sus, generat din schema: coloanele noi si bytea fara NOT NULL. Dedesubt,
-- scris de mana.

ALTER TABLE "cerere" ALTER COLUMN "fisier" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "document_furnizor" ALTER COLUMN "fisier" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fisier" ALTER COLUMN "continut" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cerere" ADD COLUMN "cheie" text;--> statement-breakpoint
ALTER TABLE "cerere" ADD COLUMN "sha256" text;--> statement-breakpoint
ALTER TABLE "document_furnizor" ADD COLUMN "cheie" text;--> statement-breakpoint
ALTER TABLE "document_furnizor" ADD COLUMN "marime" integer;--> statement-breakpoint
ALTER TABLE "fisier" ADD COLUMN "cheie" text;--> statement-breakpoint
ALTER TABLE "masuratoare" ADD COLUMN "cheie" text;--> statement-breakpoint
ALTER TABLE "masuratoare" ADD COLUMN "marime" integer;--> statement-breakpoint
CREATE INDEX "cerere_sha256_idx" ON "cerere" USING btree ("tenant_id","sha256");--> statement-breakpoint

-- 1. Randurile de dinainte: amprenta cererii (`/api/cereri-dupa-fisier` nu mai
-- citeste fisierul) si marimea avizelor si a pozelor (Setari › Contul meu).
-- Pe Render proprietarul e supus RLS-ului (FORCE): fara `app.tenant_id` nu vede
-- niciun rand, deci se completeaza tenant cu tenant. `app.purjare` lasa
-- trigger-ele `doar_adaugare` (0006) sa primeasca exact aceste UPDATE-uri; e
-- locala tranzactiei migrarii si se goleste la sfarsit.
DO $$
DECLARE t uuid;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t::text, true);
    PERFORM set_config('app.purjare', t::text, true);
    UPDATE cerere SET sha256 = encode(sha256(fisier), 'hex') WHERE fisier IS NOT NULL AND sha256 IS NULL;
    UPDATE document_furnizor SET marime = octet_length(fisier) WHERE fisier IS NOT NULL AND marime IS NULL;
    UPDATE masuratoare SET marime = octet_length(poza) WHERE poza IS NOT NULL AND marime IS NULL;
  END LOOP;
  PERFORM set_config('app.purjare', '', true);
  PERFORM set_config('app.tenant_id', '', true);
END $$;--> statement-breakpoint

-- 2. Fisierul e intr-un singur loc: octetii in baza sau cheia, nu amandoua si nu
-- niciunul. Poza din carnet ramane optionala (o pagina scrisa de mana n-are poza).
ALTER TABLE "cerere" ADD CONSTRAINT "cerere_fisier_chk" CHECK (num_nonnulls(fisier, cheie) = 1);--> statement-breakpoint
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_continut_chk" CHECK (num_nonnulls(continut, cheie) = 1);--> statement-breakpoint
ALTER TABLE "document_furnizor" ADD CONSTRAINT "document_furnizor_fisier_chk" CHECK (num_nonnulls(fisier, cheie) = 1);--> statement-breakpoint
ALTER TABLE "masuratoare" ADD CONSTRAINT "masuratoare_poza_chk" CHECK (num_nonnulls(poza, cheie) <= 1);--> statement-breakpoint

-- 3. Mutarea unui fisier vechi in depozit (`npm run fisiere-r2 -- --scrie`): un
-- singur UPDATE in plus fata de regulile de imutabilitate, si doar cu
-- `app.muta_fisier` = tenantul, pus local tranzactiei (tiparul din 0023, 0024).
-- Octetii devin NULL, cheia se pune unde era NULL, iar restul randului ramane
-- exact cum era. Orice alta schimbare, sau aceeasi fara setare, e refuzata ca
-- inainte. Coloana bytea difera de la tabel la tabel, deci vine ca argument.
CREATE OR REPLACE FUNCTION mutare_fisier_permisa(t uuid, vechi jsonb, nou jsonb, coloana text) RETURNS boolean AS $$
  SELECT coalesce(nullif(current_setting('app.muta_fisier', true), '') = t::text, false)
     AND vechi ->> coloana IS NOT NULL AND nou ->> coloana IS NULL
     AND vechi ->> 'cheie' IS NULL AND nou ->> 'cheie' IS NOT NULL
     AND (nou - coloana - 'cheie') = (vechi - coloana - 'cheie');
$$ LANGUAGE sql STABLE;--> statement-breakpoint

-- `doar_adaugare` (0006) e aceeasi pentru oferta, miscari, anexe, masuratori si
-- documente: primeste coloana fisierului ca argument doar pe ultimele doua. Fara
-- argument, `TG_ARGV[0]` e NULL si functia face exact ce facea.
CREATE OR REPLACE FUNCTION doar_adaugare() RETURNS trigger AS $$
BEGIN
  IF purjare_permisa(OLD.tenant_id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND TG_ARGV[0] IS NOT NULL
     AND mutare_fisier_permisa(OLD.tenant_id, to_jsonb(OLD), to_jsonb(NEW), TG_ARGV[0]) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% nu se % : se adauga o inregistrare noua', TG_TABLE_NAME,
    CASE WHEN TG_OP = 'DELETE' THEN 'sterge' ELSE 'modifica' END
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

DROP TRIGGER masuratoare_doar_adaugare ON "masuratoare";--> statement-breakpoint
CREATE TRIGGER masuratoare_doar_adaugare BEFORE UPDATE OR DELETE ON "masuratoare"
  FOR EACH ROW EXECUTE FUNCTION doar_adaugare('poza');--> statement-breakpoint
DROP TRIGGER document_furnizor_doar_adaugare ON "document_furnizor";--> statement-breakpoint
CREATE TRIGGER document_furnizor_doar_adaugare BEFORE UPDATE OR DELETE ON "document_furnizor"
  FOR EACH ROW EXECUTE FUNCTION doar_adaugare('fisier');--> statement-breakpoint

-- `fisier_neschimbat` (0021): un fisier din dosar se poate doar muta (alt dosar,
-- alt beneficiar). Acum si din baza in depozit; `cheie` intra in ce nu se schimba.
CREATE OR REPLACE FUNCTION fisier_neschimbat() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.fel <> 'incarcat' AND NOT purjare_permisa(OLD.tenant_id) THEN
      RAISE EXCEPTION 'fisierul % e un document al lucrarii si nu se sterge singur', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF mutare_fisier_permisa(OLD.tenant_id, to_jsonb(OLD), to_jsonb(NEW), 'continut') THEN
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.nume, NEW.tip, NEW.marime, NEW.sha256, NEW.continut, NEW.cheie, NEW.fel, NEW.document, NEW.creat_la)
     IS DISTINCT FROM (OLD.id, OLD.nume, OLD.tip, OLD.marime, OLD.sha256, OLD.continut, OLD.cheie, OLD.fel, OLD.document, OLD.creat_la) THEN
    RAISE EXCEPTION 'fisierul % nu se modifica, se poate doar muta', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

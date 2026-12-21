-- Anularea, unde lipsea (planul v2, Faza 9). Doua drumuri inapoi pe situatie, pe
-- care trigger-ul din 0020 le refuza (starea mergea doar inainte):
--
--   * „Nu am trimis-o inca”: trimisa -> de_trimis, cu trimisa_la golit (omul a
--     apasat „Am trimis-o” din greseala);
--   * „Anuleaza aprobarea”: aprobata -> trimisa, cu aprobata_la golit, doar pe
--     ultima situatie a santierului (consumul scris la aprobare il storneaza
--     aplicatia, in aceeasi tranzactie: src/server/repo.ts).
--
-- Drumul inapoi e voie doar cand tranzactia poarta `app.situatie_inapoi` =
-- `<tenant>:<santier>:<id situatie>`, pusa local de repo (ca
-- `app.redeschide_santier` in 0023). Sub setare se schimba doar starea si
-- datele ei; orice alta coloana schimbata odata, sau alt pas, e refuzat. Alta
-- situatie din aceeasi tranzactie nu e atinsa de setare. Pe santierul inchis
-- ramane refuzat de `situatie_santier_deschis` (0012/0020), care ruleaza separat.
CREATE OR REPLACE FUNCTION situatie_doar_ultima() RETURNS trigger AS $$
DECLARE
  ordine text[] := ARRAY['de_trimis', 'trimisa', 'aprobata'];
BEGIN
  IF purjare_permisa(OLD.tenant_id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    -- Fara setare, current_setting da NULL sau sirul gol: coalesce, ca sa nu iasa o conditie NULL (0013).
    IF coalesce(current_setting('app.situatie_inapoi', true), '')
       = OLD.tenant_id::text || ':' || OLD.santier_id || ':' || OLD.id THEN
      IF (to_jsonb(NEW) - 'stare' - 'trimisa_la' - 'aprobata_la')
         <> (to_jsonb(OLD) - 'stare' - 'trimisa_la' - 'aprobata_la') THEN
        RAISE EXCEPTION 'situatia % se intoarce un pas, dar nimic altceva nu se schimba odata cu asta', OLD.nr
          USING ERRCODE = 'restrict_violation';
      END IF;
      IF OLD.stare = 'trimisa' AND NEW.stare = 'de_trimis' AND NEW.trimisa_la IS NULL
         AND NEW.aprobata_la IS NOT DISTINCT FROM OLD.aprobata_la THEN
        RETURN NEW;
      END IF;
      IF OLD.stare = 'aprobata' AND NEW.stare = 'trimisa' AND NEW.aprobata_la IS NULL
         AND NEW.trimisa_la IS NOT DISTINCT FROM OLD.trimisa_la THEN
        IF EXISTS (SELECT 1 FROM situatie s
                   WHERE s.tenant_id = OLD.tenant_id AND s.santier_id = OLD.santier_id AND s.nr > OLD.nr) THEN
          RAISE EXCEPTION 'aprobarea se anuleaza doar pe ultima situatie, nu pe %', OLD.nr
            USING ERRCODE = 'restrict_violation';
        END IF;
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'situatia % nu se intoarce din % in %', OLD.nr, OLD.stare, NEW.stare
        USING ERRCODE = 'restrict_violation';
    END IF;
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
$$ LANGUAGE plpgsql;

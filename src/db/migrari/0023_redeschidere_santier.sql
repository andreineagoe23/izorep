-- Redeschiderea santierului (planul v2, Faza 7, D23): firma inchide uneori o
-- lucrare si clientul mai cere ceva. Pana acum nu exista drum inapoi.
--
-- `santier_inchis` (0012) ramane la fel pentru orice alta cale. In plus, cand
-- tranzactia poarta `app.redeschide_santier` = `<tenant>:<santier>` (pusa local de
-- `redeschideSantier`, src/server/inchidere.ts, ca `app.sterge_lucrare` in 0014),
-- santierul acela poate trece la `inchis_la` gol, si atat: orice alta coloana
-- schimbata odata cu el, sau alta data de inchidere, e refuzata. Alt santier
-- din aceeasi tranzactie nu e atins de setare.
--
-- Situatiile si miscarile nu cer nimic: trigger-ele lor (0012, 0020) se uita la
-- `inchis_la`, deci primesc din nou randuri imediat ce e gol.
CREATE OR REPLACE FUNCTION santier_inchis() RETURNS trigger AS $$
BEGIN
  IF purjare_permisa(OLD.tenant_id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF OLD.inchis_la IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'santierul % e inchis si nu se sterge', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  -- Fara setare, current_setting da NULL sau sirul gol: coalesce, ca sa nu iasa o conditie NULL (0013).
  IF coalesce(current_setting('app.redeschide_santier', true), '') = OLD.tenant_id::text || ':' || OLD.id THEN
    IF NEW.inchis_la IS NULL AND (to_jsonb(NEW) - 'inchis_la') = (to_jsonb(OLD) - 'inchis_la') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'santierul % se redeschide, dar nimic altceva nu se schimba odata cu asta', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.inchis_la IS DISTINCT FROM OLD.inchis_la OR NEW.plan IS DISTINCT FROM OLD.plan
     OR NEW.oferta_id IS DISTINCT FROM OLD.oferta_id THEN
    RAISE EXCEPTION 'santierul % e inchis: nu se mai schimba', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

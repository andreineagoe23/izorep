-- Beneficiarii, cu dosare (plan v2, Faza 4, 21 decembrie 2026; D1–D4, D10).
--
-- `beneficiar`: cine e scris pe oferte, pe firma emitentă; `cheie` e numele
-- normalizat, unic pe firmă. `dosar`: câte unul pe lucrare, plus cele făcute de
-- om. `fisier`: documentele oficiale, exact cum au plecat, și ce a pus omul.
-- Prima parte e generată din schema.ts; de la „RLS forțat” în jos, scrisă de
-- mână, ca în 0006 și 0009. Drepturile pentru `izorep_app` vin din 0002
-- (ALTER DEFAULT PRIVILEGES).
CREATE TABLE "beneficiar" (
	"tenant_id" uuid NOT NULL,
	"id" text NOT NULL,
	"firma_id" uuid NOT NULL,
	"denumire" text NOT NULL,
	"cheie" text NOT NULL,
	"unit_in" text,
	"creat_de" uuid,
	"creat_la" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "beneficiar_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "beneficiar" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dosar" (
	"tenant_id" uuid NOT NULL,
	"id" text NOT NULL,
	"beneficiar_id" text NOT NULL,
	"parinte_id" text,
	"cerere_id" text,
	"santier_id" text,
	"nume" text NOT NULL,
	"creat_de" uuid,
	"creat_la" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dosar_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "dosar" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fisier" (
	"tenant_id" uuid NOT NULL,
	"id" text NOT NULL,
	"beneficiar_id" text NOT NULL,
	"dosar_id" text,
	"nume" text NOT NULL,
	"tip" text NOT NULL,
	"marime" integer NOT NULL,
	"sha256" text NOT NULL,
	"continut" "bytea" NOT NULL,
	"fel" text NOT NULL,
	"document" text,
	"creat_de" uuid,
	"creat_la" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fisier_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "fisier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "beneficiar" ADD CONSTRAINT "beneficiar_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "beneficiar" ADD CONSTRAINT "beneficiar_firma_id_firma_id_fk" FOREIGN KEY ("firma_id") REFERENCES "public"."firma"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "beneficiar" ADD CONSTRAINT "beneficiar_creat_de_utilizator_id_fk" FOREIGN KEY ("creat_de") REFERENCES "public"."utilizator"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "beneficiar" ADD CONSTRAINT "beneficiar_unit_in_fk" FOREIGN KEY ("tenant_id","unit_in") REFERENCES "public"."beneficiar"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dosar" ADD CONSTRAINT "dosar_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dosar" ADD CONSTRAINT "dosar_creat_de_utilizator_id_fk" FOREIGN KEY ("creat_de") REFERENCES "public"."utilizator"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dosar" ADD CONSTRAINT "dosar_beneficiar_fk" FOREIGN KEY ("tenant_id","beneficiar_id") REFERENCES "public"."beneficiar"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dosar" ADD CONSTRAINT "dosar_parinte_fk" FOREIGN KEY ("tenant_id","parinte_id") REFERENCES "public"."dosar"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_creat_de_utilizator_id_fk" FOREIGN KEY ("creat_de") REFERENCES "public"."utilizator"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_beneficiar_fk" FOREIGN KEY ("tenant_id","beneficiar_id") REFERENCES "public"."beneficiar"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_dosar_fk" FOREIGN KEY ("tenant_id","dosar_id") REFERENCES "public"."dosar"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "beneficiar_firma_cheie_idx" ON "beneficiar" USING btree ("tenant_id","firma_id","cheie");--> statement-breakpoint
CREATE UNIQUE INDEX "dosar_cerere_idx" ON "dosar" USING btree ("tenant_id","cerere_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dosar_santier_idx" ON "dosar" USING btree ("tenant_id","santier_id");--> statement-breakpoint
CREATE INDEX "dosar_beneficiar_idx" ON "dosar" USING btree ("tenant_id","beneficiar_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fisier_amprenta_idx" ON "fisier" USING btree ("tenant_id","beneficiar_id",(coalesce("dosar_id", '')),"fel","sha256");--> statement-breakpoint
CREATE INDEX "fisier_dosar_idx" ON "fisier" USING btree ("tenant_id","dosar_id");--> statement-breakpoint
CREATE POLICY "beneficiar_tenant" ON "beneficiar" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "dosar_tenant" ON "dosar" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "fisier_tenant" ON "fisier" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- RLS forțat (vezi 0001: fără el, proprietarul ocolește politicile).
ALTER TABLE "beneficiar" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dosar" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fisier" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Valorile pe care le cunoaște codul. Documentul aplicației stă mereu în
-- dosarul lucrării lui; doar fișierul omului poate sta direct la beneficiar.
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_fel_chk"
  CHECK (fel IN ('incarcat', 'oferta', 'oferta_client', 'situatie', 'receptie', 'comanda'));--> statement-breakpoint
ALTER TABLE "fisier" ADD CONSTRAINT "fisier_loc_chk"
  CHECK (fel = 'incarcat' OR dosar_id IS NOT NULL);--> statement-breakpoint
-- Un dosar e al unei cereri sau al unui șantier fără cerere, nu al amândurora;
-- și stă direct la beneficiar.
ALTER TABLE "dosar" ADD CONSTRAINT "dosar_lucrare_chk"
  CHECK ((cerere_id IS NULL OR santier_id IS NULL)
     AND ((cerere_id IS NULL AND santier_id IS NULL) OR parinte_id IS NULL));--> statement-breakpoint
ALTER TABLE "beneficiar" ADD CONSTRAINT "beneficiar_unit_chk"
  CHECK (unit_in IS NULL OR unit_in <> id);--> statement-breakpoint

-- Ce a plecat la client nu se schimbă: un fișier se poate doar muta (alt dosar,
-- alt beneficiar). Documentele aplicației se șterg doar odată cu lucrarea lor
-- (`app.sterge_lucrare`, 0014) sau la purjare; cele puse de om, oricând.
CREATE OR REPLACE FUNCTION fisier_neschimbat() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.fel <> 'incarcat' AND NOT purjare_permisa(OLD.tenant_id) THEN
      RAISE EXCEPTION 'fisierul % e un document al lucrarii si nu se sterge singur', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF (NEW.id, NEW.nume, NEW.tip, NEW.marime, NEW.sha256, NEW.continut, NEW.fel, NEW.document, NEW.creat_la)
     IS DISTINCT FROM (OLD.id, OLD.nume, OLD.tip, OLD.marime, OLD.sha256, OLD.continut, OLD.fel, OLD.document, OLD.creat_la) THEN
    RAISE EXCEPTION 'fisierul % nu se modifica, se poate doar muta', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER fisier_neschimbat_trg BEFORE UPDATE OR DELETE ON "fisier"
  FOR EACH ROW EXECUTE FUNCTION fisier_neschimbat();

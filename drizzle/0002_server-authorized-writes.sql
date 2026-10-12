-- Custom SQL migration file, put your code below! --
-- Keep mutations behind Nextin's verified, owner-authorized server routes.
-- RLS still limits authenticated reads to the organizer's own launches.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON TABLE "public"."drops" FROM authenticated, anon;

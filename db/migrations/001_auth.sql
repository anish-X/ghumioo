-- Up Migration
-- Better Auth 1.7.29 PostgreSQL schema, including database-backed rate limiting.
create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);

create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index "session_userId_idx" on "session" ("userId");

create index "account_userId_idx" on "account" ("userId");

create index "verification_identifier_idx" on "verification" ("identifier");

ALTER TABLE "user"
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  ADD CONSTRAINT unique_normalized_email CHECK (email = lower(email)),
  ADD CONSTRAINT valid_identity_name CHECK (char_length(btrim(name)) BETWEEN 1 AND 100);

ALTER TABLE account ADD CONSTRAINT provider_identity UNIQUE ("providerId", "accountId");

-- A login that races with a suspension must not create a session that could
-- become usable later. Hold the user lock until the session insert commits.
CREATE FUNCTION check_active_session_user() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "user"
    WHERE id = NEW."userId" AND status = 'active' AND "emailVerified" FOR SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_active_session_user BEFORE INSERT ON "session"
  FOR EACH ROW EXECUTE FUNCTION check_active_session_user();

-- Down Migration
-- Foundation migrations are forward-only. Recover through a verified backup.

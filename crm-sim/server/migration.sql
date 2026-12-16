CREATE TABLE IF NOT EXISTS staff(
 id serial PRIMARY KEY, name text NOT NULL, login text UNIQUE NOT NULL, pass text NOT NULL,
 role text NOT NULL CHECK(role IN ('sale','manager','admin')), active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS sessions(digest text PRIMARY KEY,uid int REFERENCES staff,expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS tokens(id serial PRIMARY KEY, label text NOT NULL,digest text UNIQUE NOT NULL,uid int REFERENCES staff,
 created timestamptz DEFAULT now(),used timestamptz,revoked timestamptz);
CREATE TABLE IF NOT EXISTS api_log(id bigserial PRIMARY KEY, token_id int REFERENCES tokens, path text NOT NULL,
 page int, amount int NOT NULL, status int NOT NULL, at timestamptz DEFAULT clock_timestamp());
CREATE INDEX IF NOT EXISTS api_window ON api_log(token_id,at DESC);
CREATE TABLE IF NOT EXISTS catalog(kind text, id int, name text NOT NULL,active boolean NOT NULL DEFAULT true,PRIMARY KEY(kind,id));
CREATE TABLE IF NOT EXISTS records(
 kind text NOT NULL CHECK(kind IN ('customers','leads','lead-quotes','customer-activities','orders','billings/receipts','products')),
 id int CHECK(id>0),owner int REFERENCES staff,customer int, parent int,created timestamptz NOT NULL,updated timestamptz NOT NULL,
 body jsonb NOT NULL CHECK(jsonb_typeof(body)='object'), PRIMARY KEY(kind,id));
CREATE INDEX IF NOT EXISTS records_updated ON records(kind,updated);
CREATE INDEX IF NOT EXISTS records_customer ON records(customer,kind);
CREATE INDEX IF NOT EXISTS records_parent ON records(kind,parent);

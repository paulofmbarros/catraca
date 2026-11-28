-- Eventos (F03). Transições de status e dono imutável garantidos no banco (INV-5, R11, INV-6).
CREATE TABLE events (
  id TEXT NOT NULL,
  organizer_id TEXT NOT NULL,
  name TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  location TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT,
  cancelled_at TEXT,
  CONSTRAINT pk_events PRIMARY KEY (id),
  CONSTRAINT fk_events_organizer FOREIGN KEY (organizer_id) REFERENCES users (id),
  CONSTRAINT ck_events_id CHECK (substr(id, 1, 4) = 'evt_' AND length(id) BETWEEN 8 AND 12),
  CONSTRAINT ck_events_name CHECK (length(name) BETWEEN 1 AND 120),
  CONSTRAINT ck_events_location CHECK (length(location) BETWEEN 1 AND 200),
  CONSTRAINT ck_events_capacity CHECK (capacity >= 1),
  CONSTRAINT ck_events_price CHECK (price_cents > 0),
  CONSTRAINT ck_events_status CHECK (status IN ('draft', 'published', 'cancelled'))
);

CREATE INDEX ix_events_organizer ON events (organizer_id, created_at DESC);
CREATE INDEX ix_events_status_start ON events (status, starts_at);

-- Só draft -> published e published -> cancelled; cancelled é terminal.
CREATE TRIGGER trg_events_status_transition
BEFORE UPDATE OF status ON events
WHEN NEW.status <> OLD.status
 AND NOT ((OLD.status = 'draft' AND NEW.status = 'published')
       OR (OLD.status = 'published' AND NEW.status = 'cancelled'))
BEGIN
  SELECT RAISE(ABORT, 'transicao_de_status_invalida');
END;

CREATE TRIGGER trg_events_owner_immutable
BEFORE UPDATE OF organizer_id ON events
WHEN NEW.organizer_id <> OLD.organizer_id
BEGIN
  SELECT RAISE(ABORT, 'dono_imutavel');
END;

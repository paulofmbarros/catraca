-- Ingressos e pagamentos pendentes (F04). Regras de domínio também no banco (defesa em
-- profundidade): R06 (nasce pendente), R07 (lotação), R03 (lotação mínima), INV-2, INV-3.
CREATE TABLE tickets (
  id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  checked_in INTEGER NOT NULL DEFAULT 0,
  price_paid_cents INTEGER NOT NULL,
  channel TEXT NOT NULL,
  participant_id TEXT,
  buyer_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CONSTRAINT pk_tickets PRIMARY KEY (id),
  CONSTRAINT fk_tickets_event FOREIGN KEY (event_id) REFERENCES events (id),
  CONSTRAINT fk_tickets_participant FOREIGN KEY (participant_id) REFERENCES users (id),
  CONSTRAINT ck_tickets_id CHECK (substr(id, 1, 4) = 'tkt_' AND length(id) BETWEEN 8 AND 12),
  CONSTRAINT ck_tickets_code CHECK (length(code) = 8 AND code NOT GLOB '*[^A-Z0-9]*'),
  CONSTRAINT ck_tickets_status CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  CONSTRAINT ck_tickets_checked_in CHECK (checked_in IN (0, 1)),
  CONSTRAINT ck_tickets_price CHECK (price_paid_cents > 0),
  CONSTRAINT ck_tickets_channel CHECK (channel IN ('vitrine', 'api')),
  CONSTRAINT ck_tickets_participant_channel CHECK (
    (channel = 'vitrine' AND participant_id IS NOT NULL) OR (channel = 'api' AND participant_id IS NULL)
  ),
  CONSTRAINT ck_tickets_email CHECK (length(buyer_email) BETWEEN 3 AND 254)
);

CREATE UNIQUE INDEX ux_tickets_code ON tickets (code);
CREATE INDEX ix_tickets_event_status ON tickets (event_id, status);
CREATE INDEX ix_tickets_participant ON tickets (participant_id, created_at DESC);

-- Uma linha por ingresso; o número completo do cartão nunca é gravado. F06 estende esta tabela.
CREATE TABLE payments (
  ticket_id TEXT NOT NULL,
  card_last4 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CONSTRAINT pk_payments PRIMARY KEY (ticket_id),
  CONSTRAINT fk_payments_ticket FOREIGN KEY (ticket_id) REFERENCES tickets (id),
  CONSTRAINT ck_payments_last4 CHECK (length(card_last4) = 4 AND card_last4 NOT GLOB '*[^0-9]*')
);

-- R06: ingresso nasce pendente e sem check-in.
CREATE TRIGGER trg_tickets_nasce_pendente
BEFORE INSERT ON tickets
WHEN NEW.status <> 'pending' OR NEW.checked_in <> 0
BEGIN
  SELECT RAISE(ABORT, 'ingresso_nasce_pendente');
END;

-- R07 (rede de segurança): ocupadas (pending, confirmed) + 1 não passa da lotação.
CREATE TRIGGER trg_tickets_lotacao
BEFORE INSERT ON tickets
WHEN (SELECT count(*) FROM tickets WHERE event_id = NEW.event_id AND status IN ('pending', 'confirmed')) + 1
     > (SELECT capacity FROM events WHERE id = NEW.event_id)
BEGIN
  SELECT RAISE(ABORT, 'lotacao_excedida');
END;

-- INV-2: só pending->confirmed, pending->declined, pending->cancelled, confirmed->refunded.
CREATE TRIGGER trg_tickets_status_transition
BEFORE UPDATE OF status ON tickets
WHEN NEW.status <> OLD.status
 AND NOT ((OLD.status = 'pending' AND NEW.status IN ('confirmed', 'declined', 'cancelled'))
       OR (OLD.status = 'confirmed' AND NEW.status = 'refunded'))
BEGIN
  SELECT RAISE(ABORT, 'transicao_de_status_invalida');
END;

-- INV-2: check-in só de 0 para 1 e só em ingresso confirmado.
CREATE TRIGGER trg_tickets_checkin
BEFORE UPDATE OF checked_in ON tickets
WHEN NEW.checked_in <> OLD.checked_in
 AND NOT (OLD.checked_in = 0 AND NEW.checked_in = 1 AND OLD.status = 'confirmed')
BEGIN
  SELECT RAISE(ABORT, 'checkin_invalido');
END;

-- INV-3: colunas imutáveis depois de criadas.
CREATE TRIGGER trg_tickets_imutaveis
BEFORE UPDATE OF id, event_id, code, price_paid_cents, channel, participant_id, buyer_email ON tickets
WHEN NEW.id IS NOT OLD.id OR NEW.event_id IS NOT OLD.event_id OR NEW.code IS NOT OLD.code
  OR NEW.price_paid_cents IS NOT OLD.price_paid_cents OR NEW.channel IS NOT OLD.channel
  OR NEW.participant_id IS NOT OLD.participant_id OR NEW.buyer_email IS NOT OLD.buyer_email
BEGIN
  SELECT RAISE(ABORT, 'ingresso_imutavel');
END;

-- R03 (rede de segurança): a lotação do evento nunca fica abaixo das vagas ocupadas.
CREATE TRIGGER trg_events_lotacao_minima
BEFORE UPDATE OF capacity ON events
WHEN NEW.capacity < (SELECT count(*) FROM tickets WHERE event_id = NEW.id AND status IN ('pending', 'confirmed'))
BEGIN
  SELECT RAISE(ABORT, 'lotacao_abaixo_das_ocupadas');
END;

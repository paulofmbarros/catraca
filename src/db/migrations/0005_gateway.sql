-- Gateway simulado e worker (F06, INV-8). Estende `payments` (F04): a resposta do gateway fica
-- persistida com horário de vencimento, é aplicada uma única vez e sobrevive a reinício.
ALTER TABLE payments ADD COLUMN due_at TEXT;
ALTER TABLE payments ADD COLUMN outcome TEXT;
ALTER TABLE payments ADD COLUMN applied_at TEXT;
ALTER TABLE payments ADD COLUMN applied_result TEXT;

-- Varredura de agendamento (due_at nulo) e de vencidos, sem varrer o que já foi aplicado.
CREATE INDEX ix_payments_a_aplicar ON payments (due_at) WHERE applied_at IS NULL;

-- Domínio fechado (ALTER ADD COLUMN limita CHECK, então via gatilho).
CREATE TRIGGER trg_payments_dominio
BEFORE UPDATE OF outcome, applied_result ON payments
WHEN (NEW.outcome IS NOT NULL AND NEW.outcome NOT IN ('approved', 'declined'))
  OR (NEW.applied_result IS NOT NULL AND NEW.applied_result NOT IN ('confirmed', 'declined', 'discarded'))
BEGIN
  SELECT RAISE(ABORT, 'pagamento_dominio_invalido');
END;

-- INV-8: resposta aplicada uma única vez, até contra script.
CREATE TRIGGER trg_payments_aplicado_uma_vez
BEFORE UPDATE OF applied_at, applied_result ON payments
WHEN OLD.applied_at IS NOT NULL
 AND (NEW.applied_at IS NOT OLD.applied_at OR NEW.applied_result IS NOT OLD.applied_result)
BEGIN
  SELECT RAISE(ABORT, 'pagamento_ja_aplicado');
END;

-- INV-8: o horário previsto sobrevive a reinício sem ser sorteado de novo.
CREATE TRIGGER trg_payments_agendamento_imutavel
BEFORE UPDATE OF due_at, outcome ON payments
WHEN OLD.due_at IS NOT NULL
 AND (NEW.due_at IS NOT OLD.due_at OR NEW.outcome IS NOT OLD.outcome)
BEGIN
  SELECT RAISE(ABORT, 'pagamento_agendamento_imutavel');
END;

source "$EV/env.sh"; login
CANCEL="UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?"
echo "== C3(e)"
E_FULL=$(evento "C3 cheio" 1 "10"); P comprar $E_FULL z@example.com $CARD api
E_DRAFT=$(rascunho "C3 rascunho" 3 "10")
E_CANC=$(evento "C3 cancelado" 1 "10"); P comprar $E_CANC z@example.com $CARD api
dbx "$CANCEL" $E_CANC
Q="SELECT (SELECT count(*) FROM tickets WHERE event_id=?) a,(SELECT count(*) FROM tickets WHERE event_id=?) b,(SELECT count(*) FROM tickets WHERE event_id=?) c"
db "$Q" $E_FULL $E_DRAFT $E_CANC
echo a; P comprar evt_zzzzzzzz ana@example.com 123 api
echo b; P comprar $E_DRAFT abc $CARD api
echo c; P comprar evt_zzzzzzzz ana@example.com $CARD api
echo d; P comprar $E_DRAFT ana@example.com $CARD api
echo e; P comprar $E_CANC ana@example.com $CARD api
echo f; P comprar $E_FULL ana@example.com $CARD api
echo g; P comprar $E_FULL "" 123 api
db "$Q" $E_FULL $E_DRAFT $E_CANC
echo "== C5 rede"
E=$(evento "C5" 3 "10"); comprar_n $E 3 >/dev/null
E3=$(evento "C5c" 3 "10")
dbx "INSERT INTO tickets (id,event_id,code,status,checked_in,price_paid_cents,channel,participant_id,buyer_email) VALUES ('tkt_dup'||printf('%05d',abs(random()%100000)), ?, (SELECT code FROM tickets WHERE event_id=? LIMIT 1), 'pending', 0, 100, 'api', NULL, 'x@y.com')" $E3 $E
echo "== C9 rede + cancelado"
E=$(evento "C9b" 2 "10"); comprar_n $E 2; P lotacao $E 3
dbx "UPDATE events SET capacity=1 WHERE id=?" $E
db "SELECT capacity FROM events WHERE id=?" $E
echo "== C11"
E=$(evento "C11" 5 "10"); comprar_n $E 1; P vagas $E
dbx "$CANCEL" $E
P vagas $E; P comprar $E c@example.com $CARD api
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
dbx "UPDATE events SET status='published' WHERE id=?" $E
echo "C9 evento cancelado:"; P lotacao $E 9
echo "== C13"
E=$(evento "C13" 3 "100,00"); A=$(P comprar $E a@example.com $CARD api | jf ticketId)
dbx "UPDATE events SET price_cents=15000 WHERE id=?" $E
B=$(P comprar $E b@example.com $CARD api | jf ticketId)
db "SELECT id,price_paid_cents FROM tickets WHERE event_id=? ORDER BY rowid" $E
P transicionar $A pending confirmed; db "SELECT price_paid_cents FROM tickets WHERE id=?" $A
dbx "UPDATE tickets SET price_paid_cents=1 WHERE id=?" $A
echo "== C14"
E4=$(evento "C14b" 5 "10")
dbx "INSERT INTO tickets (id,event_id,code,status,checked_in,price_paid_cents,channel,participant_id,buyer_email) VALUES ('tkt_zz'||printf('%05d',abs(random()%100000)),?, 'ZZ'||printf('%06d',abs(random()%1000000)),'confirmed',0,100,'api',NULL,'x@y.com')" $E4
dbx "INSERT INTO tickets (id,event_id,code,status,checked_in,price_paid_cents,channel,participant_id,buyer_email) VALUES ('tkt_zz'||printf('%05d',abs(random()%100000)),?, 'ZZ'||printf('%06d',abs(random()%1000000)),'pending',1,100,'api',NULL,'x@y.com')" $E4
dbx "INSERT INTO tickets (id,event_id,code,status,checked_in,price_paid_cents,channel,participant_id,buyer_email) VALUES ('tkt_zz'||printf('%05d',abs(random()%100000)),?, 'ZZ'||printf('%06d',abs(random()%1000000)),'pending',0,100,'api','usr_part','x@y.com')" $E4
dbx "INSERT INTO tickets (id,event_id,code,status,checked_in,price_paid_cents,channel,participant_id,buyer_email) VALUES ('tkt_zz'||printf('%05d',abs(random()%100000)),?, 'ZZ'||printf('%06d',abs(random()%1000000)),'pending',0,100,'vitrine',NULL,'x@y.com')" $E4
E=$(evento "C14" 1 "10"); comprar_n $E 1
dbx "INSERT INTO tickets (id,event_id,code,status,checked_in,price_paid_cents,channel,participant_id,buyer_email) VALUES ('tkt_zz'||printf('%05d',abs(random()%100000)),?, 'ZZ'||printf('%06d',abs(random()%1000000)),'pending',0,100,'api',NULL,'x@y.com')" $E
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E4; db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
echo "== C16 rede"
E=$(evento "C16r" 8 "10"); IDS=$(comprar_n $E 3); T1=$(echo $IDS|cut -d, -f1); T2=$(echo $IDS|cut -d, -f2); T3=$(echo $IDS|cut -d, -f3)
P transicionar $T1 pending confirmed >/dev/null; P transicionar $T1 confirmed refunded; P transicionar $T2 pending declined; P transicionar $T3 pending cancelled
for t in $T1 $T3 $T2; do dbx "UPDATE tickets SET status='confirmed' WHERE id=?" $t; done
echo "== C20 rede"
E=$(evento "C20r" 5 "10"); T=$(P comprar $E t@example.com $CARD api|jf ticketId); P transicionar $T pending confirmed >/dev/null; P checkin $T
dbx "UPDATE tickets SET checked_in=0 WHERE id=?" $T
PN=$(P comprar $E p@example.com $CARD api|jf ticketId)
dbx "UPDATE tickets SET checked_in=1 WHERE id=?" $PN
echo "== C25"
E=$(evento "C25" 3 "10")
echo "N0=$(db "SELECT (SELECT count(*) FROM tickets) t,(SELECT count(*) FROM payments) p")"
dbx "CREATE TRIGGER trg_f04_falha BEFORE INSERT ON payments BEGIN SELECT RAISE(ABORT,'falha_simulada'); END"
P comprar $E a@example.com $CARD api; echo "exit=$?"
echo "N1=$(db "SELECT (SELECT count(*) FROM tickets) t,(SELECT count(*) FROM payments) p")"; P vagas $E
dbx "DROP TRIGGER trg_f04_falha"
P comprar $E a@example.com $CARD api; P vagas $E
echo "== C26"
E=$(rascunho "C26" 2 "10"); P comprar $E a@example.com $CARD api; P vagas $E
echo "publish: $(curl -s -o /dev/null -w "%{http_code}" -b $J_A -X POST $WEB/organizer/events/$E/publish)"
P comprar $E a@example.com $CARD api
dbx "$CANCEL" $E
P comprar $E b@example.com $CARD api
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E

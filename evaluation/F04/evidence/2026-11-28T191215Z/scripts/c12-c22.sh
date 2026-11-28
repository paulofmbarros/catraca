source "$EV/env.sh"; login
echo "== C12"
for r in 1 2 3 4 5 6; do E=$(evento "C12" 8 "10"); OUT=$(P rajada $E 20 --cancelar); echo "$OUT"
echo "outros=$(echo "$OUT"|jf outros) cancelado=$(echo "$OUT"|jf cancelado) soma=$(( $(echo "$OUT"|jf criado)+$(echo "$OUT"|jf sold_out)+$(echo "$OUT"|jf event_not_available) ))"
db "SELECT count(*) n FROM tickets t JOIN events e ON e.id=t.event_id WHERE e.id=? AND t.created_at > e.cancelled_at" $E
P vagas $E; P comprar $E d@example.com $CARD api; done
echo "== C15"
E=$(evento "C15" 8 "10"); IDS=$(comprar_n $E 4); echo "IDS=$IDS"
T1=$(echo "$IDS"|cut -d, -f1); T2=$(echo "$IDS"|cut -d, -f2); T3=$(echo "$IDS"|cut -d, -f3); T4=$(echo "$IDS"|cut -d, -f4)
P transicionar $T1 pending confirmed; P ingresso $T1|jf status
P transicionar $T1 confirmed refunded; P ingresso $T1|jf status
P transicionar $T2 pending declined; P ingresso $T2|jf status
P transicionar $T3 pending cancelled; P ingresso $T3|jf status
P ingresso $T4|jf status
P contar $E
echo "== C16"
PEND=$T4; DECL=$T2; CANC=$T3; REFU=$T1
CONF=$(P comprar $E conf@example.com $CARD api|jf ticketId); P transicionar $CONF pending confirmed; echo "CONF=$CONF $(P ingresso $CONF|jf status)"
chk() { echo "$1 $2->$3: $(P transicionar $4 $2 $3) | status depois=$(P ingresso $4|jf status)"; }
for p in confirmed pending declined cancelled refunded; do chk REFU refunded $p $REFU; done
for p in confirmed pending declined refunded cancelled; do chk CANC cancelled $p $CANC; done
for p in confirmed pending declined cancelled refunded; do chk DECL declined $p $DECL; done
for p in pending declined cancelled confirmed; do chk CONF confirmed $p $CONF; done
for p in refunded pending; do chk PEND pending $p $PEND; done
echo "== C17"
E=$(evento "C17" 3 "10"); T=$(P comprar $E t@example.com $CARD api|jf ticketId)
P transicionar $T confirmed refunded; P ingresso $T|jf status
P transicionar tkt_zzzzzzzz pending confirmed; echo "exit=$?"
echo "== C18"
for r in 1 2 3 4 5 6; do E=$(evento "C18" 5 "10"); T=$(P comprar $E t@example.com $CARD api|jf ticketId)
OUT=$(P disputa-transicao $T pending confirmed,declined,cancelled); echo "$OUT"; db "SELECT status FROM tickets WHERE id=?" $T; done
T=$(P comprar $E t2@example.com $CARD api|jf ticketId); P disputa-transicao $T pending confirmed,confirmed,confirmed,confirmed
echo "== C19"
E=$(evento "C19" 5 "10"); T=$(P comprar $E t@example.com $CARD api|jf ticketId)
P transicionar $T pending cancelled; P transicionar $T pending confirmed; P transicionar $T pending declined; P ingresso $T|jf status
T=$(P comprar $E t2@example.com $CARD api|jf ticketId)
P transicionar $T pending confirmed; P transicionar $T confirmed refunded; P transicionar $T pending confirmed; P transicionar $T pending declined; P ingresso $T|jf status
echo "== C20 (sem a rede dbx)"
E=$(evento "C20" 5 "10"); T=$(P comprar $E t@example.com $CARD api|jf ticketId)
P checkin $T; P transicionar $T pending confirmed; P checkin $T; P checkin $T; P ingresso $T|jf checkedIn; P ingresso $T|jf status
T2=$(P comprar $E t2@example.com $CARD api|jf ticketId); P transicionar $T2 pending declined; P checkin $T2
P transicionar $T confirmed refunded; P ingresso $T
echo "== C21"
for r in 1 2 3 4; do T=$(P comprar $E x$r@example.com $CARD api|jf ticketId); P transicionar $T pending confirmed >/dev/null; P checkin-rajada $T 20; P ingresso $T|jf checkedIn; done
T=$(P comprar $E y@example.com $CARD api|jf ticketId); P checkin-rajada $T 10
echo "== C22"
E=$(evento "C22" 5 "10"); E2=$(evento "C22b" 5 "10")
NP=part$RANDOM@example.com; curl -s -c /tmp/f04_N -o /dev/null -X POST $WEB/register -d "name=Participante F04&email=$NP&password=Senha-F04-123"
PID=$(db "SELECT id FROM users WHERE email=?" $NP | node -e 'console.log(JSON.parse(require("fs").readFileSync(0,"utf8"))[0].id)'); echo "PID=$PID"
V1=$(P comprar $E $NP $CARD vitrine $PID | jf ticketId); sleep 0.05
V2=$(P comprar $E $NP $CARD vitrine $PID | jf ticketId); sleep 0.05
V3=$(P comprar $E2 $NP $CARD vitrine $PID | jf ticketId); sleep 0.05
A1=$(P comprar $E a1@example.com $CARD api | jf ticketId); echo "V1=$V1 V2=$V2 V3=$V3 A1=$A1"
P do-participante $PID
P ingresso $V1
CODE=$(P ingresso $V1 | jf code); echo "CODE=$CODE"
echo "por-codigo E -> id: $(P por-codigo $E $CODE | jf id)"
P por-codigo $E2 $CODE; echo "exit=$?"; P por-codigo $E ZZZZZZZZ; echo "exit=$?"
P contar $E

source "$EV/env.sh"; login
echo "== C1"; E=$(evento "C1" 2 "100,00"); echo "E=$E"
R=$(P comprar $E ana@example.com $CARD api); echo "R=$R"
echo "resultado=$(echo "$R"|jf resultado) status=$(echo "$R"|jf status) code=$(echo "$R"|jf code) tid=$(echo "$R"|jf ticketId) ms=$(echo "$R"|jf ms)"
echo "$R"|jf code|grep -Eq '^[A-Z0-9]{8}$' && echo code-regex-ok; echo "$R"|jf ticketId|grep -Eq '^tkt_[a-z0-9]{8}$' && echo id-regex-ok
P vagas $E; T1=$(echo "$R"|jf ticketId)
db "SELECT status,checked_in,price_paid_cents,channel,participant_id,buyer_email FROM tickets WHERE id=?" $T1
R2=$(P comprar $E bia@example.com $CARD vitrine usr_part); echo "R2=$R2"; P vagas $E
db "SELECT channel,participant_id FROM tickets WHERE id=?" $(echo "$R2"|jf ticketId)
echo "== C2"; E=$(evento "C2" 1 "50,00"); P comprar $E a@example.com $CARD api
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
for i in 1 2 3; do P comprar $E b@example.com $CARD api; done
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E; P vagas $E

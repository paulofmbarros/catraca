source "$EV/env.sh"; login
echo "== C3 (parte sem dbx; E_CANC e a recusa (e) NAO executados)"
E_FULL=$(evento "C3 cheio" 1 "10"); P comprar $E_FULL z@example.com $CARD api
E_DRAFT=$(rascunho "C3 rascunho" 3 "10")
Q="SELECT (SELECT count(*) FROM tickets WHERE event_id=?) a,(SELECT count(*) FROM tickets WHERE event_id=?) b"
db "$Q" $E_FULL $E_DRAFT
echo a; P comprar evt_zzzzzzzz ana@example.com 123 api
echo b; P comprar $E_DRAFT abc $CARD api
echo c; P comprar evt_zzzzzzzz ana@example.com $CARD api
echo d; P comprar $E_DRAFT ana@example.com $CARD api
echo f; P comprar $E_FULL ana@example.com $CARD api
echo g; P comprar $E_FULL "" 123 api
db "$Q" $E_FULL $E_DRAFT
echo "== C4"; E=$(evento "C4" 3 "10")
echo "payments antes=$(db "SELECT count(*) n FROM payments")"
for c in 123 400000000000000 40000000000000031 "4000 0000 0000 0003" 400000000000000a ""; do echo "cartao[$c]"; P comprar $E ok@example.com "$c" api; done
for m in "" abc a@b "a b@c.com"; do echo "email[$m]"; P comprar $E "$m" $CARD api; done
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E; echo "payments depois=$(db "SELECT count(*) n FROM payments")"; P vagas $E
P comprar $E "  ANA@Example.COM " $CARD api; db "SELECT buyer_email FROM tickets WHERE event_id=?" $E

source /private/tmp/claude-501/ev/h.sh
echo "##### C6"
E=$(evento "C6" 8 "10"); TS=()
for i in 1 2 3 4 5; do TS+=($(jf ticketId <<< "$(bd "$(POST $E "$OK")")")); done
dbx "UPDATE tickets SET status='confirmed' WHERE id=?" ${TS[0]}
dbx "UPDATE tickets SET status='declined' WHERE id=?" ${TS[1]}
dbx "UPDATE tickets SET status='cancelled' WHERE id=?" ${TS[2]}
dbx "UPDATE tickets SET status='confirmed' WHERE id=?" ${TS[3]}; dbx "UPDATE tickets SET status='refunded' WHERE id=?" ${TS[3]}
dbx "UPDATE tickets SET status='confirmed' WHERE id=?" ${TS[4]}; dbx "UPDATE tickets SET checked_in=1 WHERE id=?" ${TS[4]}
for t in "${TS[@]}"; do GET /api/partner/tickets/$t; done
dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E
echo "after event cancel:"; GET /api/partner/tickets/${TS[0]}
echo "##### C8"
E=$(evento "C8" 3 "10"); db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
bodies=('{"buyerEmail":"a@example.com","cardNumber":"123"}' '{"buyerEmail":"a@example.com","cardNumber":"400000000000000"}' '{"buyerEmail":"a@example.com","cardNumber":"40000000000000031"}' '{"buyerEmail":"a@example.com","cardNumber":"4000 0000 0000 0003"}' '{"buyerEmail":"a@example.com","cardNumber":"4000-0000-0000-0003"}' '{"buyerEmail":"a@example.com","cardNumber":"400000000000000a"}' '{"buyerEmail":"a@example.com","cardNumber":""}' '{"buyerEmail":"a@example.com","cardNumber":4000000000000003}' '{"buyerEmail":"a@example.com","cardNumber":null}' '{"buyerEmail":"a@example.com"}' '{"buyerEmail":"","cardNumber":"4000000000000003"}' '{"buyerEmail":"abc","cardNumber":"4000000000000003"}' '{"buyerEmail":"a@b","cardNumber":"4000000000000003"}' '{"buyerEmail":"a b@c.com","cardNumber":"4000000000000003"}' '{"buyerEmail":123,"cardNumber":"4000000000000003"}' '{"buyerEmail":["a@b.com"],"cardNumber":"4000000000000003"}' '{"cardNumber":"4000000000000003"}' '{}' '' '{' 'null' '[]' '"texto"' '42' "$(node -e 'console.log(JSON.stringify({buyerEmail:"a@example.com",cardNumber:"4000000000000003",x:"y".repeat(20000)}))')")
for b in "${bodies[@]}"; do r=$(POST $E "$b"); echo "$(echo "${b:0:70}") => $r"; done
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(a.find(x=>x.id===process.argv[1])))' $E
echo "##### C9"
E_FULL=$(evento "C9 cheio" 1 "10"); POST $E_FULL "$OK"
E_DRAFT=$(rascunho "C9 rascunho" 3 "10")
E_CANC=$(evento "C9 cancelado" 1 "10"); POST $E_CANC "$OK"; dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E_CANC
BAD='{"buyerEmail":"x@y.com","cardNumber":"123"}'
echo a; POST evt_zzzzzzzz "$BAD"
echo b; POST $E_DRAFT "$BAD"; POST $E_CANC "$BAD"; POST $E_FULL "$BAD"
echo c; for i in evt_zzzzzzzz abc evt_ "evt_x%27--"; do POST $i "$OK"; done
echo d; POST $E_DRAFT "$OK"; echo e; POST $E_CANC "$OK"; echo f; POST $E_FULL "$OK"
for e in $E_FULL $E_DRAFT $E_CANC; do db "SELECT count(*) n FROM tickets WHERE event_id=?" $e; done
echo "##### C10"
E=$(evento "C10" 1 "50,00"); POST $E "$OK"
POST $E '{"buyerEmail":"b@example.com","cardNumber":"4000000000000003"}'; POST $E '{"buyerEmail":"b@example.com","cardNumber":"4000000000000001"}'; POST $E '{"buyerEmail":"b@example.com","cardNumber":"4000000000000002"}'
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(a.find(x=>x.id===process.argv[1])))' $E

source /tmp/ev8/h.sh
echo "== C8"; E=$(evento "C8" 3 "10"); db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
BIG=$(node -e 'console.log(JSON.stringify({buyerEmail:"a@example.com",cardNumber:"4000000000000003",x:"y".repeat(20000)}))')
bodies=('{"buyerEmail":"a@example.com","cardNumber":"123"}' '{"buyerEmail":"a@example.com","cardNumber":"400000000000000"}' '{"buyerEmail":"a@example.com","cardNumber":"40000000000000031"}' '{"buyerEmail":"a@example.com","cardNumber":"4000 0000 0000 0003"}' '{"buyerEmail":"a@example.com","cardNumber":"4000-0000-0000-0003"}' '{"buyerEmail":"a@example.com","cardNumber":"400000000000000a"}' '{"buyerEmail":"a@example.com","cardNumber":""}' '{"buyerEmail":"a@example.com","cardNumber":4000000000000003}' '{"buyerEmail":"a@example.com","cardNumber":null}' '{"buyerEmail":"a@example.com"}' '{"buyerEmail":"","cardNumber":"4000000000000003"}' '{"buyerEmail":"abc","cardNumber":"4000000000000003"}' '{"buyerEmail":"a@b","cardNumber":"4000000000000003"}' '{"buyerEmail":"a b@c.com","cardNumber":"4000000000000003"}' '{"buyerEmail":123,"cardNumber":"4000000000000003"}' '{"buyerEmail":["a@b.com"],"cardNumber":"4000000000000003"}' '{"cardNumber":"4000000000000003"}' '{}' '' '{' 'null' '[]' '"texto"' '42' "$BIG")
for b in "${bodies[@]}"; do r=$(POST $E "$b"); echo "[$(echo "$b"|cut -c1-70)] $(echo "$r"|cut -c1-60)"; done
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E; bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(a.find(x=>x.id===process.argv[1])))' $E
echo "== C9"; E_FULL=$(evento "C9 cheio" 1 "10"); st "$(POST $E_FULL "$OK")"; E_DRAFT=$(rascunho "C9 rascunho" 3 "10"); E_CANC=$(evento "C9 cancelado" 1 "10"); st "$(POST $E_CANC "$OK")"
dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E_CANC
BAD='{"buyerEmail":"x@y.com","cardNumber":"123"}'
echo a; POST evt_zzzzzzzz "$BAD"; echo b; POST $E_DRAFT "$BAD"; POST $E_CANC "$BAD"; POST $E_FULL "$BAD"
echo c; for id in evt_zzzzzzzz abc evt_ 'evt_x%27--'; do POST $id "$OK"; done
echo d; POST $E_DRAFT "$OK"; echo e; POST $E_CANC "$OK"; echo f; POST $E_FULL "$OK"
for e in $E_FULL $E_DRAFT $E_CANC; do db "SELECT count(*) n FROM tickets WHERE event_id=?" $e; done
echo "== C10"; E=$(evento "C10" 1 "50,00"); POST $E "$OK"; for c in 4000000000000003 4000000000000001 4000000000000002; do POST $E "{\"buyerEmail\":\"b@example.com\",\"cardNumber\":\"$c\"}"; done
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E; bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(a.find(x=>x.id===process.argv[1])))' $E

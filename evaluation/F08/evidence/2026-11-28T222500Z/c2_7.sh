source /tmp/ev8/h.sh
echo "== C2"; E1=$(evento "C2 pub" 2 "100,00"); E2=$(rascunho "C2 rascunho" 2 "50,00")
curl -si -H "X-Api-Key: $KEY" $API/api/partner/events | tr -d '\r' | sed -n '1p;/^[Cc]ontent-[Tt]ype/p' 
L=$(bd "$(GET /api/partner/events)")
echo "$L" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(Array.isArray(a),a.filter(x=>x.id===process.argv[1]).length,a.filter(x=>x.id===process.argv[2]).length);const o=a.find(x=>x.id===process.argv[1]);console.log(JSON.stringify(o),Object.keys(o).sort().join(","),typeof o.priceCents,typeof o.availableSeats,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/.test(o.startsAt),o.startsAt===process.argv[3]+":00-03:00",a.every(x=>Object.keys(x).length===5))' $E1 $E2 $FUT
echo "== C3"; E=$(rascunho "C3" 3 "80,00"); av(){ bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const o=a.find(x=>x.id===process.argv[1]);console.log(o?JSON.stringify(o):"ABSENT")' $E; }
av; curl -s -o /dev/null -b $J_A -X POST $WEB/organizer/events/$E/publish; av
for i in 1 2 3; do st "$(POST $E "$OK")"; av; done
dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E; av
echo "== C4"; E=$(evento "C4" 3 "100,00")
curl -s -i -w '\n%{http_code} %{time_total}\n' -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d '{"buyerEmail":"Ana@Example.com","cardNumber":"4000000000000003"}' $API/api/partner/events/$E/purchases | tr -d '\r' > c4first.txt; cat c4first.txt
R1=$(tail -n3 c4first.txt | head -1); T=$(echo "$R1"|jf ticketId); CODE=$(echo "$R1"|jf code); echo "$R1" | ks
echo "$T $CODE" | grep -E '^tkt_[a-z0-9]{8} [A-Z0-9]{8}$' && echo regex-ok
for c in 4000000000000004 4000000000000001; do curl -s -w ' %{http_code} %{time_total}\n' -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d "{\"buyerEmail\":\"b@example.com\",\"cardNumber\":\"$c\"}" $API/api/partner/events/$E/purchases; done
db "SELECT status,checked_in,price_paid_cents,channel,participant_id,buyer_email,code FROM tickets WHERE id=?" $T
db "SELECT card_last4 FROM payments WHERE ticket_id=?" $T
db "SELECT count(*) n FROM tickets WHERE buyer_email LIKE '%4000000000000003%' OR code LIKE '%4000000000000003%'"
db "SELECT count(*) n, count(DISTINCT code) d FROM tickets WHERE event_id=?" $E
echo "$E $T $CODE" > c4ids.txt
echo "== C5"; curl -si -H "X-Api-Key: $KEY" $API/api/partner/tickets/$T | tr -d '\r' | sed -n '1p;/^[Cc]ontent-[Tt]ype/p;$p'
bd "$(GET /api/partner/tickets/$T)" | ks; bd "$(GET /api/partner/tickets/$T)" | ty checkedIn
echo "== C6"; E=$(evento "C6" 8 "10"); TS=(); for i in 1 2 3 4 5; do TS+=($(bd "$(POST $E "$OK")" | jf ticketId)); done
dbx "UPDATE tickets SET status='confirmed' WHERE id=?" ${TS[0]}; dbx "UPDATE tickets SET status='declined' WHERE id=?" ${TS[1]}; dbx "UPDATE tickets SET status='cancelled' WHERE id=?" ${TS[2]}
dbx "UPDATE tickets SET status='confirmed' WHERE id=?" ${TS[3]}; dbx "UPDATE tickets SET status='refunded' WHERE id=?" ${TS[3]}; dbx "UPDATE tickets SET status='confirmed' WHERE id=?" ${TS[4]}; dbx "UPDATE tickets SET checked_in=1 WHERE id=?" ${TS[4]}
for t in "${TS[@]}"; do GET /api/partner/tickets/$t; done
dbx "UPDATE events SET status='cancelled' WHERE id=?" $E; GET /api/partner/tickets/${TS[0]}
echo "== C7"; for id in tkt_zzzzzzzz abc tkt_ 0 %20 'tkt_zzzzzzzz%27%20OR%201%3D1--' '..%2F..%2Fhealth' $(echo $T | tr a-z A-Z) $CODE; do echo "[$id] $(curl -si -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$id" | tr -d '\r' | sed -n '1p;/^[Cc]ontent-[Tt]ype/p;$p' | tr '\n' '|')"; done

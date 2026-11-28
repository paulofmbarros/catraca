source /tmp/ev8/h.sh
av(){ bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const o=a.find(x=>x.id===process.argv[1]);console.log(o?"avail="+o.availableSeats+" price="+o.priceCents:"ABSENT")' $1; }
echo "== C12"; E=$(evento "C12" 2 "10"); T1=$(bd "$(POST $E "$OK")"|jf ticketId); T2=$(bd "$(POST $E "$OK")"|jf ticketId); av $E; POST $E "$OK"
dbx "UPDATE tickets SET status='declined' WHERE id=?" $T1; av $E; POST $E "$OK"; av $E; POST $E "$OK"; GET /api/partner/tickets/$T1
echo "== C13"; E=$(evento "C13" 3 "100,00"); POST $E "$OK" >/dev/null; dbx "UPDATE events SET price_cents=15000 WHERE id=?" $E; av $E; POST $E "$OK" >/dev/null
db "SELECT id,price_paid_cents FROM tickets WHERE event_id=? ORDER BY rowid" $E
echo "== C14"; for i in 1 2 3 4; do E=$(evento "C14" 8 "10"); rajada $E 20 > /tmp/ev8/r_$i & dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E; wait
 echo "round $i: $(cat /tmp/ev8/r_$i | tr '\n' ';') sum=$(awk '{s+=$1}END{print s}' /tmp/ev8/r_$i)"; db "SELECT count(*) n FROM tickets t JOIN events e ON e.id=t.event_id WHERE e.id=? AND t.created_at > e.cancelled_at" $E; POST $E "$OK"; av $E; done
echo "== C14 adversarial (lot 300, rajada 150, cancel 0.15s)"; for i in 1 2 3; do E=$(evento "C14x" 300 "10"); rajada $E 150 > /tmp/ev8/rx_$i & sleep 0.15; dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E; wait; echo "round $i: $(cat /tmp/ev8/rx_$i | tr '\n' ';')"; db "SELECT count(*) late FROM tickets t JOIN events e ON e.id=t.event_id WHERE e.id=? AND t.created_at > e.cancelled_at" $E; POST $E "$OK"; done
echo "== C15"; E=$(evento "C15" 2 "10"); R=$(POST $E "$OK"); st "$R"; T_API=$(bd "$R"|jf ticketId)
VOUT=$(P comprar $E part@example.com $CARD vitrine usr_part); echo "$VOUT"; av $E; POST $E "$OK"
echo "== C16"; echo "$VOUT" | grep -o 'tkt_[a-z0-9]\{8\}' | head -1 > tv.txt; T_V=$(cat tv.txt); echo T_V=$T_V; GET /api/partner/tickets/$T_V; GET /api/partner/tickets/$T_API
db "SELECT channel,participant_id FROM tickets WHERE id=?" $T_API; db "SELECT channel,participant_id FROM tickets WHERE id=?" $T_V
echo "== C17"; E=$(evento "C17" 2 "10"); R=$(POST $E "$OK"); CODE=$(bd "$R"|jf code); T=$(bd "$R"|jf ticketId); echo "resp code=$CODE"; db "SELECT code FROM tickets WHERE id=?" $T
echo "== C19"; E=$(evento "C19" 5 "100,00"); R=$(POST $E '{"buyerEmail":"x@example.com","cardNumber":"4000000000000003","status":"confirmed","priceCents":1,"eventId":"evt_outro","channel":"vitrine","checkedIn":true}'); echo "$R"; T=$(bd "$R"|jf ticketId)
db "SELECT status,checked_in,price_paid_cents,channel,event_id FROM tickets WHERE id=?" $T; echo "expected event $E"
rq -H "X-Api-Key: $KEY" -H 'Content-Type: application/json; charset=utf-8' -X POST -d "$OK" $API/api/partner/events/$E/purchases
rq -H "X-Api-Key: $KEY" -H 'Content-Type:' -X POST -d "$OK" $API/api/partner/events/$E/purchases
rq -H "X-Api-Key: $KEY" -H 'Content-Type: application/x-www-form-urlencoded' -X POST -d 'buyerEmail=a%40b.com&cardNumber=4000000000000003' $API/api/partner/events/$E/purchases
echo "== C20"; LONG=$(node -e 'console.log("e".repeat(2000))'); BAD='{"buyerEmail":"x@y.com","cardNumber":"123"}'
for id in 'evt_x%27%20OR%201%3D1--' '%00' '..%2F' $LONG; do echo "[$(echo $id|cut -c1-30)] ok: $(POST "$id" "$OK") | bad: $(POST "$id" "$BAD")"; done
EM=$(node -e 'console.log("a".repeat(290)+"@example.com")'); POST $E "{\"buyerEmail\":\"$EM\",\"cardNumber\":\"4000000000000003\"}"
GET '/api/partner/events?x=1&limit=0&evento=evt_zzz' | cut -c1-40
Rr=$(POST $E "$OK"); T=$(bd "$Rr"|jf ticketId); echo "leak grep count: $(echo "$Rr$(GET /api/partner/tickets/$T)$(GET /api/partner/events)" | grep -c '4000000000000003\|ana@example.com\|participantId\|buyerEmail')"

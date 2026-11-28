source /private/tmp/claude-501/ev/h.sh
echo "##### C2"
E1=$(evento "C2 pub" 2 "100,00"); E2=$(rascunho "C2 rascunho" 2 "50,00")
curl -si -H "X-Api-Key: $KEY" $API/api/partner/events | head -1
L=$(bd "$(GET /api/partner/events)")
echo "$L" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(Array.isArray(a),a.filter(x=>x.id===process.argv[1]).length,a.filter(x=>x.id===process.argv[2]).length);const o=a.find(x=>x.id===process.argv[1]);console.log(JSON.stringify(o),Object.keys(o).sort().join(","),typeof o.priceCents,o.priceCents,typeof o.availableSeats,o.availableSeats,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/.test(o.startsAt),o.startsAt);console.log("all5",a.every(x=>Object.keys(x).length===5),a.length)' $E1 $E2
echo FUT=$FUT; curl -si -H "X-Api-Key: $KEY" $API/api/partner/events | grep -i content-type
echo "##### C3"
E=$(rascunho "C3" 3 "80,00"); echo "draft in list: $(bd "$(GET /api/partner/events)" | grep -c $E)"
curl -s -o /dev/null -b $J_A -X POST $WEB/organizer/events/$E/publish
sh(){ bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const o=a.find(x=>x.id===process.argv[1]);console.log(o?JSON.stringify(o):"ABSENT")' $E; }
sh; for i in 1 2 3; do st "$(POST $E "$OK")"; sh; done
dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E; sh
echo "##### C4"
E=$(evento "C4" 3 "100,00"); CODES=""
for c in 4000000000000003 4000000000000004 4000000000000001; do
 curl -s -w ' %{http_code} %{time_total}\n' -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d "{\"buyerEmail\":\"Ana@Example.com\",\"cardNumber\":\"$c\"}" $API/api/partner/events/$E/purchases | tee -a /tmp/f08e_c4
done
curl -si -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d "$OK" $API/api/partner/events/$(evento C4b 3 10)/purchases | grep -i content-type
echo C4E=$E > /tmp/f08e_c4env
T=$(head -1 /tmp/f08e_c4 | sed 's/.*"ticketId":"\([^"]*\)".*/\1/'); CODE=$(head -1 /tmp/f08e_c4 | sed 's/.*"code":"\([^"]*\)".*/\1/'); echo T=$T CODE=$CODE
echo "T=$T CODE=$CODE E=$E" >> /tmp/f08e_c4env
head -1 /tmp/f08e_c4 | sed 's/ 202.*//' | ks
head -1 /tmp/f08e_c4 | sed 's/ 202.*//' | node -e 'const o=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(/^tkt_[a-z0-9]{8}$/.test(o.ticketId),/^[A-Z0-9]{8}$/.test(o.code),o.status)'
db "SELECT status,checked_in,price_paid_cents,channel,participant_id,buyer_email,code FROM tickets WHERE id=?" $T
db "SELECT card_last4 FROM payments WHERE ticket_id=?" $T
db "SELECT count(*) n FROM tickets WHERE buyer_email LIKE '%4000000000000003%' OR code LIKE '%4000000000000003%'"
db "SELECT count(*) n, count(DISTINCT code) d FROM tickets WHERE event_id=?" $E
db "SELECT * FROM payments WHERE ticket_id=?" $T
echo "##### C5"
GET /api/partner/tickets/$T; GET /api/partner/tickets/$T | cut -d' ' -f2- | ks; GET /api/partner/tickets/$T | cut -d' ' -f2- | ty checkedIn
curl -si -H "X-Api-Key: $KEY" $API/api/partner/tickets/$T | grep -i content-type
echo "##### C7"
for id in tkt_zzzzzzzz abc tkt_ 0 %20 "tkt_zzzzzzzz%27%20OR%201%3D1--" "..%2F..%2Fhealth" "$(echo $T | tr a-z A-Z)" $CODE; do
 printf '%s => ' "$id"; curl -si -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$id" | tr -d '\r' | grep -iE '^HTTP|^content-type|^\{' | tr '\n' ' '; echo
done

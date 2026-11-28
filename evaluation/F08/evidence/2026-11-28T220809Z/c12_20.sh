source /private/tmp/claude-501/ev/h.sh
av(){ bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const o=a.find(x=>x.id===process.argv[1]);console.log(o?JSON.stringify(o):"ABSENT")' $1; }
echo "## mixed HTTP + probe processes"; E=$(evento C11mix 5 10); (P rajada $E 20 > /tmp/f08e_probe.out 2>&1 &); rajada $E 20; sleep 3; tail -c 400 /tmp/f08e_probe.out; echo; db "SELECT count(*) n FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')" $E
echo "##### C12"
E=$(evento C12 2 10); T1=$(jf ticketId <<< "$(bd "$(POST $E "$OK")")"); T2=$(jf ticketId <<< "$(bd "$(POST $E "$OK")")")
av $E; POST $E "$OK"; dbx "UPDATE tickets SET status='declined' WHERE id=?" $T1; av $E; POST $E "$OK"; av $E; POST $E "$OK"; GET /api/partner/tickets/$T1
echo "##### C13"
E=$(evento C13 3 "100,00"); POST $E "$OK" >/dev/null; dbx "UPDATE events SET price_cents=15000 WHERE id=?" $E; av $E; POST $E "$OK"; db "SELECT id,price_paid_cents FROM tickets WHERE event_id=? ORDER BY rowid" $E
echo "##### C14"
for i in 1 2 3 4; do
 E=$(evento C14 8 10); rajada $E 20 > /tmp/f08e_r & 
 dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E; wait
 echo "round $i: $(tr '\n' ';' < /tmp/f08e_r)"
 db "SELECT count(*) n FROM tickets t JOIN events e ON e.id=t.event_id WHERE e.id=? AND t.created_at > e.cancelled_at" $E
 db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
 POST $E "$OK"; av $E
done
echo "##### C15/16"
E=$(evento C15 2 10); R=$(POST $E "$OK"); T_API=$(jf ticketId <<< "$(bd "$R")"); echo "$R"
P comprar $E part@example.com $CARD vitrine usr_part | tee /tmp/f08e_v
av $E; POST $E "$OK"
T_V=$(sed 's/.*"id":"\(tkt_[a-z0-9]*\)".*/\1/' /tmp/f08e_v); echo T_V=$T_V
GET /api/partner/tickets/$T_V; GET /api/partner/tickets/$T_API
db "SELECT channel,participant_id FROM tickets WHERE id=?" $T_API; db "SELECT channel,participant_id FROM tickets WHERE id=?" $T_V
echo "##### C17 (isolated: db only)"; E=$(evento C17 2 10); R=$(POST $E "$OK"); CODE=$(jf code <<< "$(bd "$R")"); T=$(jf ticketId <<< "$(bd "$R")"); db "SELECT code FROM tickets WHERE id=?" $T; echo $CODE
echo "##### C19"
E=$(evento C19 5 "100,00")
R=$(POST $E '{"buyerEmail":"x@example.com","cardNumber":"4000000000000003","status":"confirmed","priceCents":1,"eventId":"evt_outro","channel":"vitrine","checkedIn":true}'); echo "$R"; T=$(jf ticketId <<< "$(bd "$R")")
db "SELECT status,checked_in,price_paid_cents,channel,event_id FROM tickets WHERE id=?" $T; echo "E=$E"
rq -H "X-Api-Key: $KEY" -H 'Content-Type: application/json; charset=utf-8' -X POST -d "$OK" $API/api/partner/events/$E/purchases
rq -H "X-Api-Key: $KEY" -H 'Content-Type:' -X POST -d "$OK" $API/api/partner/events/$E/purchases
rq -H "X-Api-Key: $KEY" -H 'Content-Type: application/x-www-form-urlencoded' -X POST -d 'buyerEmail=a%40b.com&cardNumber=4000000000000003' $API/api/partner/events/$E/purchases
echo "##### C20"
E=$(evento C20 5 10)
LONG=$(node -e 'console.log("a".repeat(2000))'); NUL=%00
for id in "evt_x%27%20OR%201%3D1--" "%00" "..%2F" "$LONG"; do echo "valid  ${id:0:25}: $(POST "$id" "$OK")"; echo "invalid ${id:0:25}: $(POST "$id" '{"cardNumber":"1"}')"; done
EM=$(node -e 'console.log("a".repeat(300)+"@example.com")'); POST $E "{\"buyerEmail\":\"$EM\",\"cardNumber\":\"4000000000000003\"}"
GET "/api/partner/events?x=1&limit=0&evento=evt_zzz" | cut -c1-60
T=$(jf ticketId <<< "$(bd "$(POST $E "$OK")")")
echo "$(POST $E "$OK")$(GET /api/partner/tickets/$T)$(GET /api/partner/events)" | grep -c "4000000000000003\|ana@example.com\|participantId\|buyerEmail"
echo "##### C22"; curl -s -w ' %{http_code}\n' $API/health

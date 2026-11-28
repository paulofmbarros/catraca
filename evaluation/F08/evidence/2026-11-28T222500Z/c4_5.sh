source /tmp/ev8/h.sh
echo "== C4"; E=$(evento "C4" 3 "100,00")
curl -s -i -w '\n%{http_code} %{time_total}\n' -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d '{"buyerEmail":"Ana@Example.com","cardNumber":"4000000000000003"}' $API/api/partner/events/$E/purchases | tr -d '\r' > c4first.txt; cat c4first.txt
R1=$(grep '^{' c4first.txt); T=$(echo "$R1"|jf ticketId); CODE=$(echo "$R1"|jf code); echo "keys: $(echo "$R1" | ks) status=$(echo "$R1"|jf status)"
echo "$T $CODE" | grep -E '^tkt_[a-z0-9]{8} [A-Z0-9]{8}$' >/dev/null && echo regex-ok
for c in 4000000000000004 4000000000000001; do curl -s -w ' %{http_code} %{time_total}\n' -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d "{\"buyerEmail\":\"b@example.com\",\"cardNumber\":\"$c\"}" $API/api/partner/events/$E/purchases; done
db "SELECT status,checked_in,price_paid_cents,channel,participant_id,buyer_email,code FROM tickets WHERE id=?" $T; echo "code resposta=$CODE"
db "SELECT card_last4 FROM payments WHERE ticket_id=?" $T
db "SELECT count(*) n FROM tickets WHERE buyer_email LIKE '%4000000000000003%' OR code LIKE '%4000000000000003%'"
db "SELECT count(*) n, count(DISTINCT code) d FROM tickets WHERE event_id=?" $E
echo "$E $T $CODE" > c4ids.txt
echo "== C5"; curl -si -H "X-Api-Key: $KEY" $API/api/partner/tickets/$T | tr -d '\r' | sed -n '1p;/^[Cc]ontent-[Tt]ype/p;$p'
bd "$(GET /api/partner/tickets/$T)" | ks; bd "$(GET /api/partner/tickets/$T)" | ty checkedIn
echo "== C7 (restante)"; for id in $(echo $T | tr a-z A-Z) $CODE; do echo "[$id] $(curl -si -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$id" | tr -d '\r' | sed -n '1p;/^[Cc]ontent-[Tt]ype/p;$p' | tr '\n' '|')"; done

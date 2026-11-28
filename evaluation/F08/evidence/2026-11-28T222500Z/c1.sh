source /tmp/ev8/h.sh
E=$(evento "C1" 3 "100,00"); T=$(jf ticketId <<< "$(bd "$(POST $E "$OK")")"); echo E=$E T=$T
routes=("GET|$API/api/partner/events" "POST|$API/api/partner/events/$E/purchases" "GET|$API/api/partner/tickets/$T")
variants=("NONE" "X-Api-Key:" "X-Api-Key: errada" "X-Api-Key: CATRACA-PARTNER-DEV-KEY" "X-Api-Key: ${KEY}X" "X-Api-Key: X${KEY}")
for r in "${routes[@]}"; do m=${r%%|*}; u=${r#*|}
 for v in "${variants[@]}"; do
  args=(-si -X $m); [ "$v" != NONE ] && args+=(-H "$v"); [ $m = POST ] && args+=(-H 'Content-Type: application/json' -d "$OK")
  out=$(curl "${args[@]}" "$u" | tr -d '\r'); echo "[$m $(basename $u|cut -c1-12) | $v] $(echo "$out"|head -1) | $(echo "$out"|grep -i '^content-type') | $(echo "$out"|tail -1)"
 done
 for v in "X-Api-Key: $KEY" "X-Api-Key: $KEY " ; do
  args=(-s -o /dev/null -w '%{http_code}' -X $m -H "$v"); [ $m = POST ] && args+=(-H 'Content-Type: application/json' -d "$OK")
  echo "[$m | '$v'] -> $(curl "${args[@]}" "$u")"
 done
done
echo "precedencia:"; curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{' $API/api/partner/events/evt_zzzzzzzz/purchases
curl -s -o /dev/null -w '%{http_code}\n' $API/api/partner/tickets/tkt_zzzzzzzz
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
echo "(n esperado: 1 + 1 da chave valida POST + 1 da chave com espaco no fim POST (aceita pelo RFC) = 3)"

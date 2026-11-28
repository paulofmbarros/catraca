source /private/tmp/claude-501/ev/h.sh
echo "### C16 redo"
E=$(evento C16 3 10); R=$(POST $E "$OK"); T_API=$(jf ticketId <<< "$(bd "$R")")
T_V=$(P comprar $E part@example.com $CARD vitrine usr_part | jf ticketId); echo T_V=$T_V
GET /api/partner/tickets/$T_V; GET /api/partner/tickets/$T_API
db "SELECT channel,participant_id FROM tickets WHERE id=?" $T_V
echo "### C14 mid-burst variant (cap 300, burst 150)"
for i in 1 2 3 4; do
 E=$(evento C14x 300 10); rajada $E 150 > /tmp/f08e_r &
 sleep 0.15; dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $E; wait
 echo "round $i: $(tr '\n' ';' < /tmp/f08e_r)"
 db "SELECT count(*) n FROM tickets t JOIN events e ON e.id=t.event_id WHERE e.id=? AND t.created_at > e.cancelled_at" $E
 db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
 POST $E "$OK"
done

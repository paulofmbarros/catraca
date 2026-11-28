source "$EV/env.sh"; login
echo "== C24"
E=$(evento "C24" 2 "10"); OUTC=$(P comprar $E c@example.com 4111111111111113 api); echo "$OUTC"; echo "$OUTC" | grep -c 4111111111111113
T=$(echo "$OUTC"|jf ticketId)
db "SELECT ticket_id,card_last4 FROM payments WHERE ticket_id=?" $T
node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');let hits=0;for(const {name} of d.prepare(\"SELECT name FROM sqlite_master WHERE type='table'\").all()){for(const r of d.prepare('SELECT * FROM \"'+name+'\"').all()){if(JSON.stringify(r).includes('4111111111111113')||JSON.stringify(r).includes('4000000000000003'))hits++}}console.log('hits='+hits)"
db "SELECT count(*) n FROM tickets t LEFT JOIN payments p ON p.ticket_id=t.id WHERE p.ticket_id IS NULL"
ls .run; echo "log grep 4111...: $(grep -c 4111111111111113 .run/server.log)"
echo "== C28"
E=$(evento "C28" 5 "10")
( seq 15 | xargs -P 15 -I{} curl -s -o /dev/null -w "%{http_code}\n" -b $J_A -X POST $WEB/organizer/events --data-urlencode "name=C28 carga {} $RANDOM" --data-urlencode "startsAt=$FUT" --data-urlencode "location=L" -d 'capacity=1&price=10' | sort | uniq -c ) & OUT=$(P rajada $E 30); wait
echo "$OUT"; echo "outros=$(echo "$OUT"|jf outros) criado=$(echo "$OUT"|jf criado) sold_out=$(echo "$OUT"|jf sold_out) ocupadas=$(echo "$OUT"|jf ocupadas)"
echo "locked hits no log: $(grep -ci 'database is locked' .run/server.log) ; na saida: $(echo "$OUT" | grep -ci 'database is locked')"
echo "== C29"
E=$(evento "C29" 1 "10")
echo "com chave: $(curl -s -o /dev/null -w "%{http_code}" -X POST -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000003"}' $API/api/partner/events/$E/purchases)"
echo "sem chave: $(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000003"}' $API/api/partner/events/$E/purchases)"
echo "GET /tickets: $(curl -s -o /dev/null -w "%{http_code}" -b /tmp/f04_N $WEB/tickets)"
echo "== C27 (ambiente atual, worktree limpo)"
db "SELECT name FROM schema_migrations ORDER BY name"
db "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('tickets','payments') ORDER BY name"
db "SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_tickets_%'"
db "SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name='trg_events_lotacao_minima'"
E=$(evento "C27" 3 "10"); R=$(P comprar $E t@example.com $CARD api); echo "$R"; T27=$(echo "$R"|jf ticketId); echo "$T27" > "$EV/t27.txt"
echo "== C23"
E=$(evento "C23" 3 "10"); R=$(P comprar $E t@example.com $CARD api); T23=$(echo "$R"|jf ticketId); P ingresso $T23 > "$EV/t23-before.txt"; echo $T23 > "$EV/t23.txt"; cat "$EV/t23-before.txt"; echo "$T27 $(P ingresso $T27)" > "$EV/t27-before.txt"
N0=$(db "SELECT count(*) n FROM tickets"); echo "N0=$N0"
npm run seed 2>&1 | tail -2; npm run seed 2>&1 | tail -2
echo "apos seed: $(db "SELECT count(*) n FROM tickets")"
npm run down 2>&1 | tail -4; npm run up 2>&1 | tail -4
echo "apos down/up: $(db "SELECT count(*) n FROM tickets")"
P ingresso $T23; diff <(P ingresso $T23) "$EV/t23-before.txt" && echo "mesmo ingresso (diff vazio)"
echo "C27 apos down/up:"; P ingresso $T27

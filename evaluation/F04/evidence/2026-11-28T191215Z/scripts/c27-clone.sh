source "$EV/env.sh"; WEB=http://localhost:3104; API=$WEB; J_A=/tmp/f04_A2; login
echo "clone HEAD: $(git rev-parse HEAD)"
db "SELECT name FROM schema_migrations ORDER BY name"
db "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('tickets','payments') ORDER BY name"
db "SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_tickets_%'"
db "SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name='trg_events_lotacao_minima'"
E=$(evento "C27clone" 3 "10"); R=$(P comprar $E t@example.com $CARD api); echo "$R"; T=$(echo "$R"|jf ticketId); B=$(P ingresso $T); echo "$B"
APP_PORT=3104 npm run down 2>&1 | tail -2; APP_PORT=3104 npm run up 2>&1 | tail -3
A=$(P ingresso $T); echo "$A"; [ "$A" = "$B" ] && echo "mesmo code e status (ingresso identico)"
APP_PORT=3104 npm run down 2>&1 | tail -2

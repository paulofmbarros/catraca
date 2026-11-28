source "$EV/env.sh"; login
echo "== C5 (sem o INSERT dbx de rede de seguranca)"
E=$(evento "C5" 40 "10"); P rajada $E 40
db "SELECT count(*) n, count(DISTINCT code) d, min(length(code)) mn, max(length(code)) mx FROM tickets WHERE event_id=?" $E
db "SELECT count(*) n FROM tickets WHERE event_id=? AND code GLOB '*[^A-Z0-9]*'" $E
db "SELECT count(*) n FROM tickets WHERE id NOT GLOB 'tkt_[a-z0-9][a-z0-9][a-z0-9][a-z0-9][a-z0-9][a-z0-9][a-z0-9][a-z0-9]'"
db "SELECT count(*)-count(DISTINCT code) dup FROM tickets"
for r in 1 2 3 4; do echo "== C6 rodada $r"; E=$(evento "C6$r" 5 "10"); OUT=$(P rajada $E 30); echo "$OUT"
db "SELECT count(*) n FROM tickets WHERE event_id=?" $E
db "SELECT count(*) n FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')" $E; P vagas $E; done
echo "== C7"
for r in 1 2 3 4; do E=$(evento "C7a$r" 1 "10"); P rajada $E 20; done
E=$(evento "C7b" 7 "10"); P rajada $E 50
E=$(evento "C7c" 10 "10"); P rajada $E 6; P vagas $E
echo "== C8"
for r in 1 2 3 4 5 6; do E=$(evento "C8" 10 "10"); OUT=$(P rajada $E 20 --lotacao 4); echo "$OUT"
echo "outros=$(echo "$OUT"|jf outros) aceita=$(echo "$OUT"|jf lotacaoAceita) final=$(echo "$OUT"|jf lotacaoFinal)"
db "SELECT (SELECT count(*) FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')) <= (SELECT capacity FROM events WHERE id=?) AS ok, (SELECT capacity FROM events WHERE id=?) AS cap" $E $E $E; done
echo "== C9 (sem dbx e sem o evento cancelado de C11)"
E=$(evento "C9" 2 "10"); comprar_n $E 2
P lotacao $E 1; db "SELECT capacity FROM events WHERE id=?" $E
P lotacao $E 2; P lotacao $E 3; P vagas $E; P lotacao $E 0; P lotacao evt_zzzzzzzz 3
echo "== C10"
E=$(evento "C10" 2 "10"); IDS=$(comprar_n $E 2); T1=${IDS%%,*}; echo "IDS=$IDS"
P lotacao $E 1
P transicionar $T1 pending declined; P vagas $E
P comprar $E nova@example.com $CARD api; P vagas $E
P comprar $E outra@example.com $CARD api
P transicionar $T1 declined confirmed

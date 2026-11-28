source /private/tmp/claude-501/ev/h.sh
chk(){ E=$1; db "SELECT count(*) n FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')" $E; db "SELECT count(*) n, count(DISTINCT code) d FROM tickets WHERE event_id=?" $E; db "SELECT (SELECT count(*) FROM tickets WHERE event_id=? AND status IN ('pending','confirmed')) <= (SELECT capacity FROM events WHERE id=?) ok" $E $E; bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log("avail",a.find(x=>x.id===process.argv[1]).availableSeats)' $E; }
for r in 1 2; do echo "## round $r cap5 burst30"; E=$(evento "C11a$r" 5 10); rajada $E 30; chk $E; done
echo "## round3 cap1 burst20"; E=$(evento C11c 1 10); rajada $E 20; chk $E
echo "## round4 cap7 burst50"; E=$(evento C11d 7 10); rajada $E 50; chk $E
echo "## round5 cap10 burst6"; E=$(evento C11e 10 10); rajada $E 6; chk $E
for r in 6 7 8; do echo "## extra round $r cap5 burst60"; E=$(evento "C11x$r" 5 10); rajada $E 60; chk $E; done
echo "## extra: 2 events interleaved"; A=$(evento C11A 3 10); B=$(evento C11B 3 10); (rajada $A 20 > /tmp/f08e_ra &) ; rajada $B 20; sleep 1; cat /tmp/f08e_ra; chk $A; chk $B

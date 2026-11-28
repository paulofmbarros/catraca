source /tmp/ev8/h.sh
echo "C11 events: occ(pending/confirmed), tickets n, distinct codes, capacity, occ<=cap"
db "SELECT e.id, e.capacity cap, sum(t.status IN ('pending','confirmed')) occ, count(t.id) n, count(DISTINCT t.code) d, sum(t.status IN ('pending','confirmed'))<=e.capacity ok FROM events e JOIN tickets t ON t.event_id=e.id WHERE e.name LIKE 'C11 %' GROUP BY e.id ORDER BY e.rowid"

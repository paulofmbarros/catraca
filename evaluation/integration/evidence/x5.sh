. /private/tmp/claude-501/lib.sh
mk(){ H=$(curl -s -b $J/A -i -d "name=$1&startsAt=2026-12-30T20:00&location=X5&capacity=3&price=10,00" $B/organizer/events | grep -i '^location'); echo $H | sed 's#.*/##' | tr -d '\r'; }
XD=$(mk X5Draft); XP=$(mk X5Pub); curl -s -b $J/A -o /dev/null -X POST $B/organizer/events/$XP/publish
r=$(curl -s -X POST "$API/api/partner/events/$XP/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"x5@example.com","cardNumber":"4000000000000001"}'); T=$(echo $r|python3 -c "import sys,json;d=json.load(sys.stdin);print(d['ticketId'])"); C=$(echo $r|python3 -c "import sys,json;d=json.load(sys.stdin);print(d['code'])")
sleep 6; echo "X5Draft=$XD X5Pub=$XP ticket=$T code=$C status=$(curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$T)"
code(){ curl -s -o /dev/null -w "%{http_code}" "$@"; }
echo "== organizer B (other owner) on A's events"
echo "B GET  mgmt published: $(code -b $J/B $B/organizer/events/$XP)  draft: $(code -b $J/B $B/organizer/events/$XD)"
echo "B POST publish A's draft: $(code -b $J/B -X POST $B/organizer/events/$XD/publish)"
echo "B POST edit A's pub (name=HACK cap=99): $(code -b $J/B -d 'name=HACK&startsAt=2026-12-30T20:00&location=H&capacity=99&price=1,00' $B/organizer/events/$XP/edit)"
echo "B POST edit A's draft: $(code -b $J/B -d 'name=HACK&startsAt=2026-12-30T20:00&location=H&capacity=99&price=1,00' $B/organizer/events/$XD/edit)"
echo "B POST check-in real code on A's event: $(code -b $J/B -d "code=$C" $B/organizer/events/$XP/check-in)"
echo "B POST cancel step1: $(code -b $J/B -X POST $B/organizer/events/$XP/cancel)  confirm: $(code -b $J/B -d 'confirmar=sim' $B/organizer/events/$XP/cancel)"
echo "B bodies leak check (check-in response):"; curl -s -b $J/B -d "code=$C" $B/organizer/events/$XP/check-in | python3 /private/tmp/claude-501/txt.py 200
echo "== state after B's attempts (A view)"
echo "ticket: $(curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$T)"
curl -s -b $J/A $B/organizer/events/$XP | python3 /private/tmp/claude-501/txt.py 700 | grep -o 'X5Pub.*Editar'
curl -s -b $J/A $B/organizer/events/$XD | python3 /private/tmp/claude-501/txt.py 300 | grep -o 'X5Draft Status: [A-Za-z]*'
echo "API lists X5Pub: $(pubevents | grep -c $XP)  X5Draft: $(pubevents | grep -c $XD)"
echo "== participant (P1) and anonymous on every sub-action"
for p in "GET:" "POST:/publish" "POST:/edit" "POST:/check-in" "POST:/cancel"; do m=${p%%:*}; s=${p#*:}; if [ $m = GET ]; then a=$(code -b $J/P1 $B/organizer/events/$XP$s); b=$(code $B/organizer/events/$XP$s); else a=$(code -b $J/P1 -X POST -d 'code=x&confirmar=sim' $B/organizer/events/$XP$s); b=$(code -X POST -d 'code=x&confirmar=sim' $B/organizer/events/$XP$s); fi; echo "$p participant=$a anonymous=$b"; done
echo "participant GET /organizer: $(code -b $J/P1 $B/organizer)  anonymous: $(code $B/organizer)"
echo "ticket after: $(curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$T)"

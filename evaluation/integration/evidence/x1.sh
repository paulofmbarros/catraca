. /private/tmp/claude-501/lib.sh
WT=/Users/paulofmbarros/Documents/catraca-wt/gate-2026-11-28T230204Z
ts(){ date -u +%T.%N | cut -c1-12; }
mk(){ H=$(curl -s -b $J/A -i -d "name=$1&startsAt=2026-12-30T20:00&location=X1&capacity=$2&price=10,00" $B/organizer/events | grep -i '^location'); E=$(echo $H | sed 's#.*/##' | tr -d '\r'); curl -s -b $J/A -o /dev/null -X POST $B/organizer/events/$E/publish; echo $E; }
buy(){ curl -s -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"x1$2@example.com\",\"cardNumber\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['ticketId'])"; }
st(){ curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$1 | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['status'])"; }
seats(){ pubevents | python3 -c "import sys,json;[print(e['availableSeats']) for e in json.load(sys.stdin) if e['id']=='$1']"; }
XA=$(mk X1A 6); XB=$(mk X1B 3); echo "events X1A=$XA X1B=$XB"
T0=$(date +%s); echo "t0 $(ts)"
a=$(buy $XA 4000000000000001); b=$(buy $XA 4000000000000002); c=$(buy $XA 4000000000000003); d=$(buy $XA 4000000000000004)
e=$(buy $XB 4000000000000003); f=$(buy $XB 4000000000000001)
echo "X1A: a(0001)=$a b(0002)=$b c(0003)=$c d(0004)=$d ; X1B: e(0003)=$e f(0001)=$f"
echo "status right after buy: a=$(st $a) b=$(st $b) c=$(st $c) d=$(st $d) e=$(st $e) f=$(st $f); seatsA=$(seats $XA) seatsB=$(seats $XB)"
cd $WT; echo "down#1 $(ts)"; npm run -s down 2>&1 | tail -2
while [ $(( $(date +%s) - T0 )) -lt 8 ]; do sleep 1; done
echo "up#1 $(ts) (t0+$(( $(date +%s) - T0 ))s)"; npm run -s up 2>&1 | tail -3
# re-login (sessions persist in DB but ensure)
curl -s -c $J/A -o /dev/null -d 'email=organizador.a@catraca.test&password=Organizador-A-1' $B/login
for i in $(seq 1 20); do sa=$(st $a); sb=$(st $b); sf=$(st $f); echo "$(ts) a=$sa b=$sb f=$sf e=$(st $e) c=$(st $c) d=$(st $d)"; [ "$sa" != pending ] && [ "$sb" != pending ] && [ "$sf" != pending ] && break; sleep 1; done
echo "-- cancel X1B (e still pending?) e=$(st $e) at $(ts) (t0+$(( $(date +%s) - T0 )))"
curl -s -b $J/A -o /dev/null -w "cancel step1 %{http_code}\n" -X POST $B/organizer/events/$XB/cancel
curl -s -b $J/A -o /dev/null -w "cancel confirm %{http_code}\n" -d 'confirmar=sim' $B/organizer/events/$XB/cancel
sleep 2; echo "after cancel: e=$(st $e) f=$(st $f) $(ts)"
echo "down#2 $(ts)"; cd $WT; npm run -s down 2>&1 | tail -2
while [ $(( $(date +%s) - T0 )) -lt 47 ]; do sleep 1; done
echo "up#2 $(ts) (t0+$(( $(date +%s) - T0 ))s) -- c,d,(e discarded) answers are overdue"; npm run -s up 2>&1 | tail -3
curl -s -c $J/A -o /dev/null -d 'email=organizador.a@catraca.test&password=Organizador-A-1' $B/login
for i in $(seq 1 20); do sc=$(st $c); sd=$(st $d); echo "$(ts) c=$sc d=$sd e=$(st $e) f=$(st $f)"; [ "$sc" != pending ] && [ "$sd" != pending ] && break; sleep 1; done
sleep 3; echo "final $(ts): a=$(st $a) b=$(st $b) c=$(st $c) d=$(st $d) e=$(st $e) f=$(st $f); seatsA=$(seats $XA) (esperado 4) ; X1B in API list? $(pubevents | grep -c $XB)"
curl -s -b $J/A $B/organizer/events/$XA | python3 /private/tmp/claude-501/txt.py 600 | grep -o 'Painel.*Editar'
curl -s -b $J/A $B/organizer/events/$XB | python3 /private/tmp/claude-501/txt.py 600 | grep -o 'Painel.*Editar\|Painel.*Check'

. /private/tmp/claude-501/lib.sh
mk(){ H=$(curl -s -b $J/A -i -d "name=$1&startsAt=2026-12-30T20:00&location=X2&capacity=$2&price=10,00" $B/organizer/events | grep -i '^location'); E=$(echo $H | sed 's#.*/##' | tr -d '\r'); curl -s -b $J/A -o /dev/null -X POST $B/organizer/events/$E/publish; echo $E; }
buy(){ curl -s -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"x2$2@example.com\",\"cardNumber\":\"$2\"}"; }
tid(){ python3 -c "import sys,json;print(json.load(sys.stdin)['$1'])"; }
st(){ curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$1 | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['status'],d['checkedIn'])"; }
ci(){ curl -s -b $J/A --data-urlencode "code=$2" $B/organizer/events/$1/check-in | grep -o '<p id="resultado-checkin"[^>]*>[^<]*' | sed 's/.*data-resultado="\([a-z_]*\)"[^>]*>/\1 :: /'; }
XC=$(mk X2C 6); XD=$(mk X2D 6); echo "XC=$XC XD=$XD"
u=$(buy $XC 4000000000000001); uT=$(echo "$u"|tid ticketId); uC=$(echo "$u"|tid code)
d=$(buy $XC 4000000000000002); dT=$(echo "$d"|tid ticketId); dC=$(echo "$d"|tid code)
p=$(buy $XC 4000000000000003); pT=$(echo "$p"|tid ticketId); pC=$(echo "$p"|tid code)
v=$(buy $XC 4000000000000001); vT=$(echo "$v"|tid ticketId); vC=$(echo "$v"|tid code)
w=$(buy $XD 4000000000000001); wT=$(echo "$w"|tid ticketId); wC=$(echo "$w"|tid code)
x=$(buy $XD 4000000000000003); xT=$(echo "$x"|tid ticketId); xC=$(echo "$x"|tid code)
echo "XC tickets: u(confirm->used)=$uC d(declined)=$dC p(pending 0003)=$pC v(confirmed unused)=$vC ; XD: w(confirm->used)=$wC x(pending)=$xC"
sleep 6; echo "states: u=$(st $uT) d=$(st $dT) p=$(st $pT) v=$(st $vT) w=$(st $wT) x=$(st $xT)"
echo "[setup] check-in u in XC: $(ci $XC $uC)"; echo "[setup] check-in w in XD: $(ci $XD $wC)"
echo "== pre-cancel XC (event published) =="
echo "invalid&used  (w of XD used, checked in XC): $(ci $XC $wC)   expect invalido"
echo "invalid&pending (x of XD pending in XC):    $(ci $XC $xC)   expect invalido"
echo "notconfirmed(pending p):  $(ci $XC $pC)   expect nao_confirmado"
echo "notconfirmed(declined d): $(ci $XC $dC)   expect nao_confirmado"
echo "used (u again):           $(ci $XC $uC)   expect ja_utilizado"
LC=$(echo $vC | tr 'A-Z' 'a-z' | sed 's/./& /g')
echo "normalised lower+spaces v ('$LC'): $(ci $XC " $LC ")   expect liberado"
echo "used again v:             $(ci $XC $vC)   expect ja_utilizado"
echo "empty code:               $(ci $XC '')   expect invalido"
echo "== cancel XC =="
curl -s -b $J/A -o /dev/null -w "cancel confirm %{http_code}\n" -d 'confirmar=sim' $B/organizer/events/$XC/cancel
sleep 1; echo "states: u=$(st $uT) d=$(st $dT) p=$(st $pT) v=$(st $vT)"
echo "== post-cancel XC =="
echo "cancelled&used&refunded (u): $(ci $XC $uC)   expect cancelado"
echo "cancelled&used (v):          $(ci $XC $vC)   expect cancelado"
echo "cancelled&cancelled-ticket (p): $(ci $XC $pC)   expect cancelado"
echo "cancelled&declined (d):      $(ci $XC $dC)   expect cancelado"
echo "invalid&cancelled (w of XD): $(ci $XC $wC)   expect invalido"
echo "invalid&cancelled (garbage): $(ci $XC ZZZZZZZZ)   expect invalido"
echo "XD untouched: w again in XD: $(ci $XD $wC)  expect ja_utilizado ; x now $(st $xT)"

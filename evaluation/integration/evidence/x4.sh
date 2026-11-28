. /private/tmp/claude-501/lib.sh; . /private/tmp/claude-501/ids.sh
WT=/Users/paulofmbarros/Documents/catraca-wt/gate-2026-11-28T230204Z
tid(){ python3 -c "import sys,json;print(json.load(sys.stdin)['$1'])"; }
st(){ curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/$1; echo; }
probe(){ (cd $WT && npm run -s probe -- por-codigo $X4 $1 | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])"); }
ci(){ curl -s -b $J/A --data-urlencode "code=$1" $B/organizer/events/$X4/check-in | grep -o '<p id="resultado-checkin"[^>]*>[^<]*' | sed 's/.*data-resultado="\([a-z_]*\)"[^>]*>/\1 :: /'; }
panel(){ curl -s -b $J/A $B/organizer/events/$X4 | python3 /private/tmp/claude-501/txt.py 700 | grep -o 'Painel.*Editar'; }
avail(){ echo "API availableSeats: $(pubevents | python3 -c "import sys,json;[print(e['availableSeats']) for e in json.load(sys.stdin) if e['id']=='$X4']")"; echo "vitrine (P1 logged): $(curl -s -b $J/P1 $B/events/$X4 | grep -o 'Vagas dispon[^<]*\|Ingressos esgotados')"; }
S1C=P538P5UM; S1=$(probe $S1C)
A1j=$(curl -s -X POST "$API/api/partner/events/$X4/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"x4a1@example.com","cardNumber":"4000000000000001"}'); A1=$(echo $A1j|tid ticketId); A1C=$(echo $A1j|tid code)
curl -s -b $J/P1 -o /dev/null -d "cardNumber=4000000000000003" $B/events/$X4/purchase
A2j=$(curl -s -X POST "$API/api/partner/events/$X4/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"x4a2@example.com","cardNumber":"4000000000000003"}'); A2=$(echo $A2j|tid ticketId); A2C=$(echo $A2j|tid code)
S2C=$(curl -s -b $J/P1 $B/tickets | python3 -c "import sys,re;h=sys.stdin.read();print(re.findall(r'Evento: X4.*?Status: (\w+).*?Código: (\w+)',h,re.S)[0][1])"); echo "raw S2 code: $S2C"
S2C=$(curl -s -b $J/P1 $B/tickets | python3 -c "
import sys,re;h=re.sub(r'<[^>]*>',' ',sys.stdin.read());h=re.sub(r'\s+',' ',h)
print([c for c in re.findall(r'Evento: X4 \S+ \S+ Status: \w+ Código: (\w+)',h) if c!='P538P5UM'][0])"); S2=$(probe $S2C)
echo "S1(vitrine 0001)=$S1 code $S1C; A1(api 0001)=$A1 code $A1C; S2(vitrine 0003)=$S2 code $S2C; A2(api 0003)=$A2 code $A2C"
echo "-- right after buys:"; avail; panel
sleep 6; echo "-- +6s:"; st $S1; st $A1; st $S2; st $A2; avail; panel
echo "-- check-in both channels:"; echo "S1: $(ci $S1C)"; echo "A1: $(ci $A1C)"; echo "S2 (pending): $(ci $S2C)"; echo "A2 (pending): $(ci $A2C)"
echo "-- partner lookup shows checkedIn:"; st $S1; st $A1; panel
echo "-- cancel at $(date -u +%T.%N|cut -c1-12)"; curl -s -b $J/A -o /dev/null -w "cancel %{http_code}\n" -d 'confirmar=sim' $B/organizer/events/$X4/cancel
sleep 1; echo "+1s: S1..A2:"; st $S1; st $A1; st $S2; st $A2; panel
echo "check-in S1 after cancel: $(ci $S1C)"; echo "check-in A1 after cancel: $(ci $A1C)"
echo "tickets page (P1) after cancel:"; curl -s -b $J/P1 $B/tickets | python3 /private/tmp/claude-501/txt.py 600

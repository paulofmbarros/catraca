#!/bin/bash
# usage: run-items.sh <evidence-dir>
E=$1; W=http://localhost:3001; KEY=catraca-partner-dev-key
mkdir -p $E; cd $E
rm -f j_*
x(){ n=$1; shift; echo "\$ curl $*" >> $n.txt; curl -si "$@" >> $n.txt; echo -e "\n---" >> $n.txt; }
for p in register login; do echo "$p: $(curl -s -o /dev/null -w '%{http_code}' $W/$p)" >> C1.txt; done
curl -s $W/register > C1-register.html; curl -s $W/login > C1-login.html
grep -o '<input[^>]*>' C1-register.html >> C1.txt; grep -o '<input[^>]*>' C1-login.html >> C1.txt
# C2
x C2 -c j_ana -X POST $W/register -d 'name=Ana Teste&email=Ana1@Example.com&password=senha-12345'
# C3
echo "## logged" > C3.txt; curl -s -b j_ana $W/ >> C3.txt; echo -e "\n## visitor" >> C3.txt; curl -s $W/ >> C3.txt
# C4
x C4 -X POST $W/register -d 'name=Ana Teste&email=Ana1@Example.com&password=senha-99999'
x C4 -X POST $W/register -d 'name=Outra&email=ANA1@EXAMPLE.COM&password=senha-99999'
x C4 -X POST $W/login -d 'email=ana1@example.com&password=senha-12345'
x C4 -X POST $W/login -d 'email=ana1@example.com&password=senha-99999'
# C5
x C5 -X POST $W/register -d 'name=Z&email=c5a@example.com&password=1234567'
x C5 -X POST $W/register -d 'name=Z&email=abc&password=senha-12345'
x C5 -X POST $W/register --data-urlencode 'name=' -d 'email=c5c@example.com&password=senha-12345'
N101=$(printf 'a%.0s' $(seq 1 101)); N100=$(printf 'a%.0s' $(seq 1 100))
x C5 -X POST $W/register -d "name=$N101&email=c5d@example.com&password=senha-12345"
for em in c5a@example.com c5c@example.com c5d@example.com; do x C5login -X POST $W/login -d "email=$em&password=senha-12345"; done
# C6
x C6 -c j_p -X POST $W/login -d 'email=participante@catraca.test&password=Participante-1'
x C6 -X POST $W/login -d 'email=PARTICIPANTE@CATRACA.TEST&password=Participante-1'
# C7
x C7 -X POST $W/login -d 'email=participante@catraca.test&password=errada-123'
x C7 -X POST $W/login -d 'email=ninguem@example.com&password=errada-123'
# C8
cp j_p j_p_old; OLD=$(awk '/catraca_session/{print $7}' j_p_old); echo "old cookie value len ${#OLD}" > C8.txt
x C8 -b j_p -c j_p -X POST $W/logout
x C8 -H "Cookie: catraca_session=$OLD" $W/organizer
x C8 -H "Cookie: catraca_session=$OLD" $W/
x C8 -X POST $W/logout
# C9
x C9 -c j_A -X POST $W/login -d 'email=organizador.a@catraca.test&password=Organizador-A-1'
x C9 -c j_B -X POST $W/login -d 'email=organizador.b@catraca.test&password=Organizador-B-1'
echo "A: $(curl -s -b j_A $W/organizer | grep -o 'Área do organizador' | head -1) status $(curl -s -o /dev/null -w '%{http_code}' -b j_A $W/organizer)" >> C9.txt
echo "B: $(curl -s -b j_B $W/organizer | grep -o 'Área do organizador' | head -1) status $(curl -s -o /dev/null -w '%{http_code}' -b j_B $W/organizer)" >> C9.txt
# C10
echo "role/organizer in register form:" > C10.txt; grep -ci 'role\|organizer' C1-register.html >> C10.txt
x C10 -c j_x -X POST $W/register -d 'name=Eve&email=eve@example.com&password=senha-12345&role=organizer'
echo "eve /organizer: $(curl -s -o /dev/null -w '%{http_code}' -b j_x $W/organizer)" >> C10.txt
# C11
for m in "GET /organizer" "GET /organizer/events" "GET /organizer/events/evt_xxxx" "POST /organizer/events"; do set -- $m; x C11 -X $1 $W$2; done
# C12
for m in "GET /organizer" "GET /organizer/events" "GET /organizer/events/evt_xxxx" "POST /organizer/events"; do set -- $m; x C12 -b j_ana -X $1 $W$2; done
echo "participante seed:" >> C12.txt
curl -s -c j_p -o /dev/null -X POST $W/login -d 'email=participante@catraca.test&password=Participante-1'
for m in "GET /organizer" "GET /organizer/events" "GET /organizer/events/evt_xxxx" "POST /organizer/events"; do set -- $m; x C12 -b j_p -X $1 $W$2; done
# C13
x C13 -H "Cookie: catraca_session=abc" $W/organizer
x C13 -H "Cookie: catraca_session=$(printf 'x%.0s' $(seq 1 200))" $W/organizer
# C14
for r in "GET /api/partner/events" "POST /api/partner/events/evt_x/purchases" "GET /api/partner/tickets/tkt_x" "GET /api/partner/qualquer"; do set -- $r
 for h in none "X-Api-Key: errada" "X-Api-Key:"; do
  if [ "$h" = none ]; then H=(); else H=(-H "$h"); fi
  if [ $1 = POST ]; then x C14 -X POST "${H[@]}" -H 'Content-Type: application/json' -d '{}' $W$2; else x C14 "${H[@]}" $W$2; fi
 done; done
# C15
for r in "GET /api/partner/events" "GET /api/partner/tickets/tkt_x" "POST /api/partner/events/evt_x/purchases"; do set -- $r
 echo "$r -> $(curl -s -o /dev/null -w '%{http_code}' -X $1 -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"a@b.co","cardNumber":"4000000000000001"}' $W$2)" >> C15.txt; done
# C16
x C16 -X POST -H 'Content-Type: application/json' -d '{"cardNumber":"123"}' $W/api/partner/events/evt_x/purchases
# C18
x C18 -X POST $W/login -H "Origin: http://evil.example" -d 'email=participante@catraca.test&password=Participante-1'
x C18 -X POST $W/login -H "Origin: $W" -d 'email=participante@catraca.test&password=Participante-1'
# C19
rm -f C19-codes.txt
seq 1 10 | xargs -P 10 -I{} curl -s -o /dev/null -w '%{http_code}\n' -X POST $W/register -d "name=Race&email=race19@example.com&password=senha-12345" > C19-codes.txt
sort C19-codes.txt | uniq -c > C19.txt
x C19 -X POST $W/login -d 'email=race19@example.com&password=senha-12345'

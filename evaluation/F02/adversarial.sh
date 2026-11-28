#!/bin/bash
E=$1; cd $E; W=http://localhost:3001; KEY=catraca-partner-dev-key
echo "logins after seeds:" >> C17.txt
for c in "participante@catraca.test Participante-1" "organizador.a@catraca.test Organizador-A-1" "organizador.b@catraca.test Organizador-B-1"; do set -- $c; echo "$1 -> $(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' -X POST $W/login -d "email=$1&password=$2")" >> C17.txt; done
A=adversarial.txt; : > $A
y(){ echo "\$ curl $*" >> $A; curl -si "$@" | grep -vE '^(Date|Connection|Keep-Alive|Transfer)' | grep -v '^  ' | cut -c1-300 >> $A; echo -e "\n---" >> $A; }
y -H 'X-Api-Key;' $W/api/partner/events
y -H "X-Api-Key: $KEY" $W/api/partner/events
y -H "X-Api-Key:   $KEY  " $W/api/partner/events
y -H "X-Api-Key: ${KEY} x" $W/api/partner/events
y -H "X-Api-Key: ${KEY^^}" $W/api/partner/events
y -H "x-api-key: $KEY" $W/api/partner/events
y -H "X-Api-Key: $KEY" $W/api/partner/
y -H "X-Api-Key: $KEY" $W/api/partner
y $W/api/partner
y $W/api/partner/
y $W/API/partner/events
y $W/api/partner/events/
y -b j_A $W/organizer/
y -b j_A $W/organizer/events/
y -b j_A $W/Organizer
y $W/Organizer
y $W/organizer//events
y -b j_ana $W/Organizer
y -b j_ana $W/organizer/%65vents
y -b j_ana "$W/organizer/events/..%2f"
y -b j_ana "$W/organizer?x=1"
y -b j_A $W/login
y -b j_A $W/register
y -X POST -b j_A $W/login -d 'email=participante@catraca.test&password=Participante-1'
y -X POST $W/login -d 'email=  PARTICIPANTE@catraca.test  &password=Participante-1'
y -X POST $W/login -d 'email=participante@catraca.test&password=participante-1'
y -X POST $W/register -d 'name=<script>alert(1)</script>&email=xss@example.com&password=senha-12345'
y -X POST $W/register -d 'name=  &email=ws@example.com&password=senha-12345'
y -X POST $W/register -d 'name=Pwd&email=pw8@example.com&password=12345678'
y -X POST $W/register -d 'name=Pwd&email=pw8b@example.com&password=        '
y -X POST $W/register -d 'name=Long&email=long@example.com&password='$(printf 'p%.0s' $(seq 1 201))
y -X POST $W/register -H 'Content-Type: application/json' -d '{"name":"J","email":"j@example.com","password":"senha-12345"}'
y -X POST $W/register
y -X POST $W/login
y -X POST $W/login -H 'Origin: null' -d 'email=participante@catraca.test&password=Participante-1'
y -X POST $W/login -H 'Origin: http://localhost:3001.evil.com' -d 'email=participante@catraca.test&password=Participante-1'
y -X POST $W/logout -H 'Origin: http://evil.example'
y -X PUT $W/api/partner/events
y -X DELETE $W/organizer/events/x -b j_ana
y -X OPTIONS $W/api/partner/events
y $W/health

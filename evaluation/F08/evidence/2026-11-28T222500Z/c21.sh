source /tmp/ev8/h.sh
E=evt_hum3ileh; T=tkt_eeo4p7p4; CODE=EFDX7FES
echo before: $(GET /api/partner/tickets/$T)
npm run -s down 2>&1 | tail -3; npm run -s up 2>&1 | tail -2
echo after: $(GET /api/partner/tickets/$T)
bd "$(GET /api/partner/events)" | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(a.find(x=>x.id===process.argv[1])))' $E
echo "compra no evento de C4 (cheio, 3 compras): $(POST $E "$OK")"
E2=$(evento "C21" 3 "100,00"); echo "compra em evento novo: $(POST $E2 "$OK")"
curl -s -w ' %{http_code}\n' $API/health

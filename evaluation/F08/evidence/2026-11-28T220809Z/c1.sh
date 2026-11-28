source /private/tmp/claude-501/ev/h.sh
E=$(evento "C1" 3 "100,00"); echo E=$E
R=$(POST $E "$OK"); echo "$R"; T=$(jf ticketId <<< "$(bd "$R")"); echo T=$T
variants=("" "X-Api-Key:" "X-Api-Key: errada" "X-Api-Key: $KEY " "X-Api-Key: CATRACA-PARTNER-DEV-KEY")
for v in 0 1 2 3 4; do
 for route in "GET /api/partner/events" "POST /api/partner/events/$E/purchases" "GET /api/partner/tickets/$T"; do
  m=${route%% *}; p=${route#* }
  args=(-si -X $m)
  [ -n "${variants[$v]}" ] && args+=(-H "${variants[$v]}")
  [ $m = POST ] && args+=(-H 'Content-Type: application/json' -d "$OK")
  out=$(curl "${args[@]}" $API$p | tr -d '\r')
  echo "variant[$v] $route => $(echo "$out"|head -1) | $(echo "$out"|grep -i '^content-type') | $(echo "$out"|tail -1)"
 done
done
echo "--- valid key"
for route in "GET /api/partner/events" "POST /api/partner/events/$E/purchases" "GET /api/partner/tickets/$T"; do
  m=${route%% *}; p=${route#* }; args=(-s -o /dev/null -w '%{http_code}' -X $m -H "X-Api-Key: $KEY"); [ $m = POST ] && args+=(-H 'Content-Type: application/json' -d "$OK"); echo "$route => $(curl "${args[@]}" $API$p)"
done
echo "--- precedence"
curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{' $API/api/partner/events/evt_zzzzzzzz/purchases
curl -s -w ' %{http_code}\n' $API/api/partner/tickets/tkt_zzzzzzzz
echo "--- raw socket trailing space / variants"
node -e '
const net=require("net");
function raw(path,hdr,method="GET",body=""){return new Promise(r=>{const s=net.connect(3208,"127.0.0.1");let d="";s.on("data",x=>d+=x);s.on("end",()=>r(d.split("\r\n\r\n")[0].split("\r\n")[0]+" | "+d.split("\r\n\r\n").slice(1).join("")));
s.write(`${method} ${path} HTTP/1.1\r\nHost: localhost\r\n${hdr}Connection: close\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)})}
(async()=>{
const K="catraca-partner-dev-key";
for(const [n,h] of [["trailing space","X-Api-Key: "+K+" \r\n"],["leading extra space","X-Api-Key:  "+K+"\r\n"],["trailing tab","X-Api-Key: "+K+"\t\r\n"],["exact","X-Api-Key: "+K+"\r\n"],["no space after colon","X-Api-Key:"+K+"\r\n"],["lowercase header name","x-api-key: "+K+"\r\n"],["dup header good+bad","X-Api-Key: bad\r\nX-Api-Key: "+K+"\r\n"],["dup good+bad","X-Api-Key: "+K+"\r\nX-Api-Key: bad\r\n"],["trailing NUL-ish %","X-Api-Key: "+K+"x\r\n"],["prefix","X-Api-Key: catraca-partner-dev-ke\r\n"]])
 console.log(n.padEnd(22),await raw("/api/partner/events",h));
})()'

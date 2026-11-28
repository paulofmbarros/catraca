export APP_PORT=3208 DB_PATH=/Users/paulofmbarros/Documents/catraca-wt/evalrun-F08b/data-eval.db
cd /Users/paulofmbarros/Documents/catraca-wt/evalrun-F08b
WEB=http://localhost:3208; API=$WEB; KEY=catraca-partner-dev-key
J_A=/tmp/ev8/J_A; J_P=/tmp/ev8/J_P
curl -s -c $J_A -o /dev/null -X POST $WEB/login -d 'email=organizador.a@catraca.test&password=Organizador-A-1'
curl -s -c $J_P -o /dev/null -X POST $WEB/login -d 'email=participante@catraca.test&password=Participante-1'
FUT=$(node -e "console.log(new Date(Date.now()+30*864e5-3*36e5).toISOString().slice(0,16))")
CARD=4000000000000003
P() { npm run -s probe -- "$@"; }
jf() { node -e 'const o=JSON.parse(require("fs").readFileSync(0,"utf8"));const v=o[process.argv[1]];console.log(v!==null&&typeof v==="object"?JSON.stringify(v):v)' "$1"; }
ks() { node -e 'const o=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(Object.keys(o).sort().join(","))'; }
ty() { node -e 'const o=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(typeof o[process.argv[1]])' "$1"; }
db()  { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');console.log(JSON.stringify(d.prepare(process.argv[1]).all(...process.argv.slice(2))))" "$@"; }
dbx() { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');try{console.log('ok '+d.prepare(process.argv[1]).run(...process.argv.slice(2)).changes)}catch(e){console.log('ERRO: '+e.message)}" "$@"; }
idde() { sed -n 's/^[Ll]ocation: \/organizer\/events\///p' | tr -d '\r'; }
rascunho() { curl -si -b $J_A -X POST $WEB/organizer/events --data-urlencode "name=$1 $RANDOM$RANDOM" --data-urlencode "startsAt=$FUT" --data-urlencode "location=Local F08" --data-urlencode "capacity=$2" --data-urlencode "price=$3" | idde; }
evento() { local id; id=$(rascunho "$1" "$2" "$3"); curl -s -o /dev/null -b $J_A -X POST $WEB/organizer/events/$id/publish; echo $id; }
rq() { local f s; f=$(mktemp); s=$(curl -s -o $f -w '%{http_code}' "$@"); echo "$s $(cat $f)"; rm -f $f; }
st() { echo "${1%% *}"; }
bd() { echo "${1#* }"; }
GET()  { rq -H "X-Api-Key: $KEY" "$API$1"; }
POST() { rq -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d "$2" "$API/api/partner/events/$1/purchases"; }
OK='{"buyerEmail":"ana@example.com","cardNumber":"4000000000000003"}'
rajada() { seq 1 $2 | xargs -P $2 -I{} curl -s -o /dev/null -w '%{http_code}\n' -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -X POST -d '{"buyerEmail":"r{}@example.com","cardNumber":"4000000000000003"}' $API/api/partner/events/$1/purchases | sort | uniq -c | sed 's/^ *//'; }
